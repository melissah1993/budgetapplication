import { z } from "@/lib/validation/zod";
import {
  LAST_DAY_OF_MONTH,
  PROJECTED_CADENCES,
  WEEKEND_RULES,
} from "@/domain/paychecks/schedule";
import { parseDollarsToCents } from "@/lib/money/parse";
import { isoDateSchema } from "@/lib/validation/finance";

/**
 * Boundary schema for the pay schedule form. The amount arrives as typed
 * text and leaves as integer cents; days arrive as numbers from a select.
 */

export const PAY_SCHEDULE_NAME_MAX_LENGTH = 80;
/** $1,000,000.00 per paycheck. */
export const PAYCHECK_MAX_CENTS = 100_000_000n;
/** The first semimonthly payday, so the second always fits in February. */
export const FIRST_PAY_DAY_MAX = 28;

const AMOUNT_MESSAGE = "Enter the amount you take home, such as 1850.75.";

const amountSchema = z.string().transform((value, ctx) => {
  const cents = parseDollarsToCents(value);
  if (cents === null || cents === 0n) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: AMOUNT_MESSAGE });
    return z.NEVER;
  }
  if (cents > PAYCHECK_MAX_CENTS) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "That amount is larger than Mission Control supports.",
    });
    return z.NEVER;
  }
  return cents;
});

/** A real calendar date: "2026-02-30" is refused, not rolled into March. */
export const calendarDateSchema = isoDateSchema.refine((value) => {
  const [year, month, day] = value.split("-").map(Number) as [
    number,
    number,
    number,
  ];
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    year >= 2000 &&
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}, "Enter a real date.");

const daySchema = z.number().int().min(1).max(LAST_DAY_OF_MONTH).nullable();

export const payScheduleFormSchema = z
  .object({
    /** Null creates a schedule; an id edits that schedule. */
    id: z.string().uuid().nullable(),
    name: z
      .string()
      .trim()
      .min(1, "Enter a name, such as the employer.")
      .max(
        PAY_SCHEDULE_NAME_MAX_LENGTH,
        `Use ${PAY_SCHEDULE_NAME_MAX_LENGTH} characters or fewer.`,
      ),
    cadence: z.enum(PROJECTED_CADENCES),
    /** Net pay per paycheck. */
    amount: amountSchema,
    /** Biweekly only: a payday, recent or upcoming. */
    anchorDate: calendarDateSchema.nullable(),
    payDay: daySchema,
    secondPayDay: daySchema,
    weekendRule: z.enum(WEEKEND_RULES),
  })
  .superRefine((form, ctx) => {
    const issue = (path: string, message: string) =>
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: [path], message });

    if (form.cadence === "biweekly") {
      if (form.anchorDate === null) {
        issue("anchorDate", "Enter the date of a payday.");
      }
      return;
    }
    if (form.payDay === null) {
      issue("payDay", "Choose the day you're paid.");
    }
    if (form.cadence === "semimonthly") {
      if (form.payDay !== null && form.payDay > FIRST_PAY_DAY_MAX) {
        issue("payDay", `Choose a day from 1 to ${FIRST_PAY_DAY_MAX}.`);
      }
      if (form.secondPayDay === null) {
        issue("secondPayDay", "Choose the second day you're paid.");
      } else if (form.payDay !== null && form.secondPayDay <= form.payDay) {
        issue("secondPayDay", "Choose a day after the first payday.");
      }
    }
  })
  // Only the fields the cadence uses are kept.
  .transform((form) => ({
    ...form,
    anchorDate: form.cadence === "biweekly" ? form.anchorDate : null,
    payDay: form.cadence === "biweekly" ? null : form.payDay,
    secondPayDay: form.cadence === "semimonthly" ? form.secondPayDay : null,
    // A biweekly payday repeats its weekday, so a rule never applies.
    weekendRule: form.cadence === "biweekly" ? "none" : form.weekendRule,
  }));

export type PayScheduleFormInput = z.input<typeof payScheduleFormSchema>;
export type ValidatedPayScheduleForm = z.output<typeof payScheduleFormSchema>;

export type PayScheduleFormField =
  | "name"
  | "cadence"
  | "amount"
  | "anchorDate"
  | "payDay"
  | "secondPayDay"
  | "weekendRule";

const FIELDS: readonly PayScheduleFormField[] = [
  "name",
  "cadence",
  "amount",
  "anchorDate",
  "payDay",
  "secondPayDay",
  "weekendRule",
];

const FALLBACK_MESSAGES: Record<PayScheduleFormField, string> = {
  name: "Enter a name.",
  cadence: "Choose how often you're paid.",
  amount: AMOUNT_MESSAGE,
  anchorDate: "Enter the date of a payday.",
  payDay: "Choose the day you're paid.",
  secondPayDay: "Choose the second day you're paid.",
  weekendRule: "Choose what happens when payday is on a weekend.",
};

/** The first message per field, ready to show beside that field. */
export function payScheduleFieldErrors(
  error: z.ZodError,
): Partial<Record<PayScheduleFormField, string>> {
  const errors: Partial<Record<PayScheduleFormField, string>> = {};
  for (const issue of error.issues) {
    const field = issue.path[0] as PayScheduleFormField;
    if (!FIELDS.includes(field) || errors[field]) continue;
    errors[field] =
      issue.code === z.ZodIssueCode.custom || field === "name"
        ? issue.message
        : FALLBACK_MESSAGES[field];
  }
  return errors;
}
