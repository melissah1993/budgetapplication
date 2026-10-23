import { z } from "@/lib/validation/zod";
import { parseDollarsToCents } from "@/lib/money/parse";
import { isoDateSchema } from "./finance";

/**
 * Boundary schema for the Goals tab's create/edit form. Amounts arrive as the
 * text the user typed and leave as integer cents; nothing is coerced.
 *
 * The two amounts are named for their role in the form, not for a meaning:
 * `goalAmount` is the target of a savings goal or the starting balance of a
 * debt goal, and `progressAmount` is what has been saved or paid so far. The
 * service gives them their meaning from the goal type.
 */

export const GOAL_NAME_MAX_LENGTH = 120;
/** $100,000,000.00 per amount — the same ceiling first-run setup applies. */
export const GOAL_MAX_CENTS = 10_000_000_000n;

export const GOAL_PRIORITIES = ["high", "medium", "low"] as const;
export type GoalPriority = (typeof GOAL_PRIORITIES)[number];

const amountSchema = z.string().transform((value, ctx) => {
  const cents = parseDollarsToCents(value);
  if (cents === null) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Enter an amount such as 2000 or 2000.50.",
    });
    return z.NEVER;
  }
  if (cents > GOAL_MAX_CENTS) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "That amount is larger than Mission Control supports.",
    });
    return z.NEVER;
  }
  return cents;
});

function isRealCalendarDate(isoDate: string): boolean {
  const parsed = new Date(`${isoDate}T00:00:00.000Z`);
  return (
    !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === isoDate
  );
}

export const goalFormSchema = z.object({
  /** Null creates a goal; an id edits that goal. */
  id: z.string().uuid().nullable(),
  name: z
    .string()
    .trim()
    .min(1, "Enter a name.")
    .max(
      GOAL_NAME_MAX_LENGTH,
      `Use ${GOAL_NAME_MAX_LENGTH} characters or fewer.`,
    ),
  goalType: z.enum([
    "emergency_fund",
    "debt_payoff",
    "promo_payoff",
    "sinking_fund",
    "future_purchase",
    "retirement",
    "investment",
    "travel",
    "home_maintenance",
    "custom",
  ]),
  goalAmount: amountSchema,
  progressAmount: amountSchema,
  /** Empty text means "no target date". */
  targetDate: z
    .union([
      z.literal(""),
      isoDateSchema.refine(isRealCalendarDate, "Enter a real calendar date."),
    ])
    .transform((value) => (value === "" ? null : value)),
  priority: z.enum(GOAL_PRIORITIES),
  /** Null leaves the goal with no funding source. */
  fundingBucketId: z.string().uuid().nullable(),
  /** A debt-payoff goal may name one of the user's debts. */
  linkedDebtId: z.string().uuid().nullable().default(null),
});

/** What the form sends: amounts and the date are still text. */
export type GoalFormInput = z.input<typeof goalFormSchema>;
/** What the service receives: integer cents and a date or null. */
export type ValidatedGoalForm = z.output<typeof goalFormSchema>;

export type GoalFormField =
  | "name"
  | "goalType"
  | "goalAmount"
  | "progressAmount"
  | "targetDate"
  | "priority"
  | "fundingBucketId"
  | "linkedDebtId";

const FIELDS: readonly GoalFormField[] = [
  "name",
  "goalType",
  "goalAmount",
  "progressAmount",
  "targetDate",
  "priority",
  "fundingBucketId",
  "linkedDebtId",
];

const FALLBACK_MESSAGES: Partial<Record<GoalFormField, string>> = {
  goalType: "Choose a goal type.",
  priority: "Choose a priority.",
  targetDate: "Enter a date, or leave it empty.",
  fundingBucketId: "Choose a bucket from the list.",
};

function isField(value: unknown): value is GoalFormField {
  return FIELDS.includes(value as GoalFormField);
}

/** The first message per field, ready to show beside that field. */
export function goalFormFieldErrors(
  error: z.ZodError,
): Partial<Record<GoalFormField, string>> {
  const errors: Partial<Record<GoalFormField, string>> = {};
  for (const issue of error.issues) {
    const field = issue.path[0];
    if (!isField(field) || errors[field]) continue;
    errors[field] =
      issue.code === z.ZodIssueCode.custom || field === "name"
        ? issue.message
        : (FALLBACK_MESSAGES[field] ?? issue.message);
  }
  return errors;
}
