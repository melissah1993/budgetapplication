import type { DebtPaymentInput, DebtPaymentSplit } from "@/types/finance";
import { debtPaymentInputSchema } from "@/lib/validation/finance";

export function separateDebtPayments(
  input: DebtPaymentInput,
): DebtPaymentSplit {
  debtPaymentInputSchema.parse(input);

  if (input.totalPaymentCents < input.minimumPaymentCents) {
    throw new Error("Total payment is below the contractual minimum.");
  }

  const minimumCents = input.minimumPaymentCents;
  const extraCents = input.totalPaymentCents - minimumCents;

  return { minimumCents, extraCents };
}
