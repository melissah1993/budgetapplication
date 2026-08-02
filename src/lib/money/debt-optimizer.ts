export interface DebtOptimizerInput {
  debts: Array<{
    id: string;
    name: string;
    balanceCents: number;
    aprBasisPoints: number;
    minimumPaymentCents: number;
  }>;
  extraPaymentCents: number;
}

export interface DebtOptimizerRecommendation {
  debtId: string;
  debtName: string;
  projectedExtraPaymentCents: number;
  assumption: string;
}

/**
 * Pure debt optimizer stub. Returns a projection, not financial advice.
 */
export function recommendNextDebtPayment(
  input: DebtOptimizerInput,
): DebtOptimizerRecommendation | null {
  if (input.debts.length === 0 || input.extraPaymentCents <= 0) {
    return null;
  }

  const target = [...input.debts].sort(
    (a, b) => b.aprBasisPoints - a.aprBasisPoints,
  )[0];

  return {
    debtId: target.id,
    debtName: target.name,
    projectedExtraPaymentCents: input.extraPaymentCents,
    assumption:
      "Projection assumes directing the next extra payment to the highest APR balance.",
  };
}
