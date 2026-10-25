import { z } from "@/lib/validation/zod";
import { MANUAL_ENTRY_KINDS } from "@/domain/cash-flow/manual-entry";
import { parseDollarsToCents } from "@/lib/money/parse";
import { calendarDateSchema } from "@/lib/validation/pay-schedule";

/** The largest amount one entry may record. */
export const MANUAL_TRANSACTION_MAX_CENTS = 5_000_000_000n;
export const MANUAL_DESCRIPTION_MAX = 120;

const AMOUNT_MESSAGE = "Enter the amount, such as 12.50.";

/**
 * A transaction typed in by hand (rules.md Transactions #14). The amount
 * arrives as typed text and leaves as integer cents. Which kinds fit which
 * accounts is checked against the user's accounts in the service.
 */
// Checked on the field, so its message appears alongside the others.
const amountSchema = z.string().transform((value, ctx) => {
  const cents = parseDollarsToCents(value);
  if (cents === null || cents <= 0n) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: AMOUNT_MESSAGE });
    return z.NEVER;
  }
  if (cents > MANUAL_TRANSACTION_MAX_CENTS) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "That amount is larger than Mission Control supports.",
    });
    return z.NEVER;
  }
  return cents;
});

export const manualTransactionSchema = z
  .object({
    kind: z.enum(MANUAL_ENTRY_KINDS),
    accountId: z.string().uuid(),
    toAccountId: z.string().uuid().nullable(),
    occurredOn: calendarDateSchema,
    amount: amountSchema,
    description: z.string().trim().min(1).max(MANUAL_DESCRIPTION_MAX),
    bucketId: z.string().uuid().nullable(),
  })
  .transform(({ amount, ...rest }) => ({ ...rest, amountCents: amount }));

export type ManualTransactionInput = z.input<typeof manualTransactionSchema>;
export type ValidatedManualTransaction = z.output<
  typeof manualTransactionSchema
>;

export type ManualTransactionField =
  "accountId" | "toAccountId" | "occurredOn" | "amount" | "description";

const FIELD_MESSAGES: Record<ManualTransactionField, string> = {
  accountId: "Choose an account.",
  toAccountId: "Choose the account the money went to.",
  occurredOn: "Enter the date it happened.",
  amount: AMOUNT_MESSAGE,
  description: `Describe what it was, in ${MANUAL_DESCRIPTION_MAX} characters or fewer.`,
};

/** The first message per field, ready to show beside that field. */
export function manualTransactionFieldErrors(
  error: z.ZodError,
): Partial<Record<ManualTransactionField, string>> {
  const errors: Partial<Record<ManualTransactionField, string>> = {};
  for (const issue of error.issues) {
    const field = issue.path[0];
    if (typeof field !== "string" || !(field in FIELD_MESSAGES)) continue;
    const key = field as ManualTransactionField;
    if (errors[key]) continue;
    errors[key] =
      issue.code === z.ZodIssueCode.custom
        ? issue.message
        : FIELD_MESSAGES[key];
  }
  return errors;
}
