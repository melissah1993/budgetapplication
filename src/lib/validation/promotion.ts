import { z } from "@/lib/validation/zod";
import { DEBT_MAX_CENTS } from "@/lib/validation/debt";
import { parseDollarsToCents } from "@/lib/money/parse";

const TOO_LARGE = "That amount is larger than Mission Control supports.";
const AMOUNT = "Enter an amount, such as 300 or 300.00.";

export const promotionFormSchema = z.object({
  id: z.string().uuid().nullable(),
  debtId: z.string().uuid(),
  balance: z.string().transform((value, ctx) => {
    const cents = parseDollarsToCents(value);
    if (cents === null) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: AMOUNT });
      return z.NEVER;
    }
    if (cents > DEBT_MAX_CENTS) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: TOO_LARGE });
      return z.NEVER;
    }
    return cents;
  }),
  expiresOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date."),
  isDeferredInterest: z.boolean(),
});

export type PromotionFormInput = z.input<typeof promotionFormSchema>;
export type PromotionFormField = keyof PromotionFormInput;

export function promotionFieldErrors(
  error: z.ZodError,
): Partial<Record<PromotionFormField, string>> {
  const fields: Partial<Record<PromotionFormField, string>> = {};
  for (const issue of error.issues) {
    const key = issue.path[0];
    if (
      typeof key === "string" &&
      fields[key as PromotionFormField] === undefined
    ) {
      fields[key as PromotionFormField] = issue.message;
    }
  }
  return fields;
}
