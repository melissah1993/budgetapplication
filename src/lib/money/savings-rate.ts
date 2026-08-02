import type { SavingsRateResult } from "@/types/finance";

export function calculateSavingsRate(input: {
  savingsCents: number;
  incomeCents: number;
}): SavingsRateResult {
  if (input.incomeCents <= 0) {
    return {
      savingsCents: input.savingsCents,
      incomeCents: input.incomeCents,
      rateBasisPoints: 0,
      projectionLabel: "Insufficient income data for a savings-rate projection.",
    };
  }

  const rateBasisPoints = Math.round(
    (input.savingsCents / input.incomeCents) * 10_000,
  );

  return {
    savingsCents: input.savingsCents,
    incomeCents: input.incomeCents,
    rateBasisPoints,
    projectionLabel: "Projected savings rate based on supplied totals.",
  };
}
