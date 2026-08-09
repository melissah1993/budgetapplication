import type { SavingsRateResult } from "@/types/finance";

export function calculateSavingsRate(input: {
  savingsCents: bigint;
  incomeCents: bigint;
}): SavingsRateResult {
  if (input.incomeCents <= 0n) {
    return {
      savingsCents: input.savingsCents,
      incomeCents: input.incomeCents,
      rateBasisPoints: 0,
      projectionLabel:
        "Insufficient income data for a savings-rate projection.",
    };
  }

  // Rate is a derived ratio (not an authoritative money amount), so converting
  // to Number for the division is safe within cents-scale magnitudes.
  const rateBasisPoints = Math.round(
    (Number(input.savingsCents) / Number(input.incomeCents)) * 10_000,
  );

  return {
    savingsCents: input.savingsCents,
    incomeCents: input.incomeCents,
    rateBasisPoints,
    projectionLabel: "Projected savings rate based on supplied totals.",
  };
}
