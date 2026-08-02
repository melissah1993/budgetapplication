import type { SafeToSpendResult } from "@/types/finance";
import { formatCents } from "@/lib/money/format";
import type { ScenarioRecommendation } from "./types";

export type PurchasePaymentMethod = "cash" | "credit_card" | "financed";

export interface PurchaseScenarioInput {
  baseline: SafeToSpendResult;
  purchaseAmountCents: bigint;
  purchaseDate: string;
  paymentMethod: PurchasePaymentMethod;
  /** Optional: if supplied, a cash purchase within this amount is "safe within budget". */
  discretionaryBudgetRemainingCents?: bigint;
}

export interface PurchaseScenarioResult {
  baselineSafeToSpendCents: bigint;
  projectedSafeToSpendCents: bigint;
  immediateCashImpactCents: bigint;
  addsNewRevolvingDebt: boolean;
  recommendation: ScenarioRecommendation;
  warnings: string[];
  assumptions: string[];
}

/**
 * Projects the impact of a single proposed purchase on safe-to-spend.
 * docs/rules.md #1: scenarios never alter production data — this is a pure
 * projection over an already-computed baseline.
 */
export function simulatePurchase(
  input: PurchaseScenarioInput,
): PurchaseScenarioResult {
  const baselineSafeToSpendCents = input.baseline.amountCents;

  // A cash purchase draws down spendable cash immediately. Credit-card and
  // financed purchases don't reduce today's cash — they create a new debt
  // obligation instead (docs/rules.md: credit-card purchases are spending,
  // but the *cash* impact and the *debt* impact are distinct concepts).
  const immediateCashImpactCents =
    input.paymentMethod === "cash" ? -input.purchaseAmountCents : 0n;
  const projectedSafeToSpendCents =
    baselineSafeToSpendCents + immediateCashImpactCents;
  const addsNewRevolvingDebt = input.paymentMethod === "credit_card";

  const warnings: string[] = [];
  let recommendation: ScenarioRecommendation;

  if (baselineSafeToSpendCents < 0n) {
    recommendation = "high_risk";
    warnings.push(
      "Baseline safe-to-spend is already negative before this purchase — existing obligations are underfunded.",
    );
  } else if (input.paymentMethod === "cash" && projectedSafeToSpendCents < 0n) {
    recommendation = "wait";
    warnings.push(
      `This purchase would take safe-to-spend negative by ${formatCents(-projectedSafeToSpendCents)}.`,
    );
  } else if (addsNewRevolvingDebt) {
    recommendation = "safe_with_adjustment";
    warnings.push(
      "This purchase would add new credit-card debt. Consider paying from cash to avoid new revolving debt.",
    );
  } else if (input.paymentMethod === "financed") {
    recommendation = "safe_with_adjustment";
    warnings.push(
      "Financing this purchase creates a new installment obligation whose future minimum payments are not yet reflected in safe-to-spend projections.",
    );
  } else if (
    input.discretionaryBudgetRemainingCents !== undefined &&
    input.purchaseAmountCents <= input.discretionaryBudgetRemainingCents
  ) {
    recommendation = "safe_within_budget";
  } else {
    recommendation = "safe_now";
  }

  return {
    baselineSafeToSpendCents,
    projectedSafeToSpendCents,
    immediateCashImpactCents,
    addsNewRevolvingDebt,
    recommendation,
    warnings,
    assumptions: [
      "Debt payoff-date impact and interest-cost impact are not modeled yet; only the immediate cash and safe-to-spend impact are projected.",
      "Savings and emergency-fund impact are not modeled unless reflected in the supplied baseline.",
      "This is a projection based on the supplied inputs, not a guarantee.",
    ],
  };
}
