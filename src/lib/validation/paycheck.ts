import { z } from "@/lib/validation/zod";
import { parseDollarsToCents } from "@/lib/money/parse";
import {
  PAYCHECK_MAX_CENTS,
  calendarDateSchema,
} from "@/lib/validation/pay-schedule";

/**
 * Boundary schema for recording what happened to a payday: it arrived, on a
 * date and for an amount, or it was skipped. The amount arrives as typed
 * text and leaves as integer cents.
 */

const AMOUNT_MESSAGE = "Enter the amount that arrived, such as 1842.50.";

export const paycheckOutcomeSchema = z
  .object({
    scheduleId: z.string().uuid(),
    /** The projected payday being settled. */
    expectedOn: calendarDateSchema,
    outcome: z.enum(["received", "skipped"]),
    receivedOn: calendarDateSchema.nullable(),
    amount: z.string().nullable(),
  })
  .transform((form, ctx) => {
    if (form.outcome === "skipped") {
      return { ...form, receivedOn: null, amountCents: null };
    }
    if (form.receivedOn === null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["receivedOn"],
        message: "Enter the day it arrived.",
      });
    }
    const cents =
      form.amount === null ? null : parseDollarsToCents(form.amount);
    if (cents === null || cents === 0n) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["amount"],
        message: AMOUNT_MESSAGE,
      });
    } else if (cents > PAYCHECK_MAX_CENTS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["amount"],
        message: "That amount is larger than Mission Control supports.",
      });
    }
    return { ...form, amountCents: cents };
  });

export type PaycheckOutcomeInput = z.input<typeof paycheckOutcomeSchema>;
export type ValidatedPaycheckOutcome = z.output<typeof paycheckOutcomeSchema>;

export type PaycheckOutcomeField = "receivedOn" | "amount";

/** The first message per field, ready to show beside that field. */
export function paycheckOutcomeFieldErrors(
  error: z.ZodError,
): Partial<Record<PaycheckOutcomeField, string>> {
  const errors: Partial<Record<PaycheckOutcomeField, string>> = {};
  for (const issue of error.issues) {
    const field = issue.path[0];
    if (field === "receivedOn" && !errors.receivedOn) {
      errors.receivedOn =
        issue.code === z.ZodIssueCode.custom
          ? issue.message
          : "Enter the day it arrived.";
    }
    if (field === "amount" && !errors.amount) {
      errors.amount =
        issue.code === z.ZodIssueCode.custom ? issue.message : AMOUNT_MESSAGE;
    }
  }
  return errors;
}
