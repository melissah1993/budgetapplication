import { z } from "@/lib/validation/zod";
import { BILL_AMOUNT_KINDS, BILL_FREQUENCIES } from "@/domain/cash-flow/bills";
import { FUNDING_STRATEGIES } from "@/domain/cash-flow/bill-funding";
import { parseDollarsToCents } from "@/lib/money/parse";

/**
 * Boundary schema for the bill form. The amount arrives as typed text and
 * leaves as integer cents; days and months arrive as numbers from selects.
 */

export const BILL_NAME_MAX_LENGTH = 80;
/** $1,000,000.00 per bill. */
export const BILL_MAX_CENTS = 100_000_000n;

const AMOUNT_MESSAGE = "Enter the amount, such as 1250 or 89.99.";

const amountSchema = z.string().transform((value, ctx) => {
  const cents = parseDollarsToCents(value);
  if (cents === null || cents === 0n) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: AMOUNT_MESSAGE });
    return z.NEVER;
  }
  if (cents > BILL_MAX_CENTS) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "That amount is larger than Mission Control supports.",
    });
    return z.NEVER;
  }
  return cents;
});

export const billFormSchema = z
  .object({
    /** Null creates a bill; an id edits that bill. */
    id: z.string().uuid().nullable(),
    name: z
      .string()
      .trim()
      .min(1, "Enter a name, such as Rent.")
      .max(
        BILL_NAME_MAX_LENGTH,
        `Use ${BILL_NAME_MAX_LENGTH} characters or fewer.`,
      ),
    amountKind: z.enum(BILL_AMOUNT_KINDS),
    /** The amount, or a variable bill's conservative estimate. */
    amount: amountSchema,
    frequency: z.enum(BILL_FREQUENCIES),
    dueDay: z.number().int().min(1).max(31),
    dueMonth: z.number().int().min(1).max(12).nullable(),
    paymentAccountId: z.string().uuid().nullable(),
    isEssential: z.boolean(),
    isAutopay: z.boolean(),
    /** Which paydays fund it: the last before it is due, or the last two. */
    strategy: z.enum(FUNDING_STRATEGIES),
    /** The pay schedule it is paid from; null means any. */
    scheduleId: z.string().uuid().nullable(),
  })
  .superRefine((form, ctx) => {
    if (form.frequency !== "monthly" && form.dueMonth === null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["dueMonth"],
        message: "Choose a month it's due.",
      });
    }
    if (form.paymentAccountId === null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["paymentAccountId"],
        message: "Choose the account it's paid from.",
      });
    }
  })
  .transform((form) => ({
    ...form,
    dueMonth: form.frequency === "monthly" ? null : form.dueMonth,
    paymentAccountId: form.paymentAccountId!,
  }));

export type BillFormInput = z.input<typeof billFormSchema>;
export type ValidatedBillForm = z.output<typeof billFormSchema>;

export type BillFormField =
  | "name"
  | "amountKind"
  | "amount"
  | "frequency"
  | "dueDay"
  | "dueMonth"
  | "paymentAccountId"
  | "strategy"
  | "scheduleId";

const FIELDS: readonly BillFormField[] = [
  "name",
  "amountKind",
  "amount",
  "frequency",
  "dueDay",
  "dueMonth",
  "paymentAccountId",
  "strategy",
  "scheduleId",
];

const FALLBACK_MESSAGES: Record<BillFormField, string> = {
  name: "Enter a name.",
  amountKind: "Choose whether the amount is fixed or varies.",
  amount: AMOUNT_MESSAGE,
  frequency: "Choose how often it's due.",
  dueDay: "Choose the day it's due.",
  dueMonth: "Choose a month it's due.",
  paymentAccountId: "Choose the account it's paid from.",
  strategy: "Choose which paydays pay it.",
  scheduleId: "Choose a pay schedule.",
};

/** The first message per field, ready to show beside that field. */
export function billFieldErrors(
  error: z.ZodError,
): Partial<Record<BillFormField, string>> {
  const errors: Partial<Record<BillFormField, string>> = {};
  for (const issue of error.issues) {
    const field = issue.path[0] as BillFormField;
    if (!FIELDS.includes(field) || errors[field]) continue;
    errors[field] =
      issue.code === z.ZodIssueCode.custom || field === "name"
        ? issue.message
        : FALLBACK_MESSAGES[field];
  }
  return errors;
}
