import type { SafeToSpendResult } from "@/types/finance";
import { formatCents } from "@/lib/money/format";
import { DEBT_STRATEGIES } from "@/domain/debt/rank-debts";
import type {
  DebtRecommendation,
  DebtStrategyInput,
} from "@/domain/debt/rank-debts";
import type { ScenarioRecommendation } from "./types";

export interface PaymentScenarioInput {
  baseline: SafeToSpendResult;
  extraPaymentCents: bigint;
  strategyInput: DebtStrategyInput;
  strategyName?: keyof typeof DEBT_STRATEGIES;
}

export interface PaymentScenarioResult {
  baselineSafeToSpendCents: bigint;
  projectedSafeToSpendCents: bigint;
  recommendedDebtPayment: DebtRecommendation | null;
  recommendation: ScenarioRecommendation;
  warnings: string[];
  assumptions: string[];
}

/**
 * Projects the immediate cash impact of an extra debt payment and shows
 * which debt it would target under the chosen strategy (see
 * src/domain/debt/rank-debts.ts). docs/rules.md #1: never alters production
 * data — this is a pure projection over an already-computed baseline.
 */
export function simulatePayment(
  input: PaymentScenarioInput,
): PaymentScenarioResult {
  const baselineSafeToSpendCents = input.baseline.amountCents;
  const projectedSafeToSpendCents =
    baselineSafeToSpendCents - input.extraPaymentCents;

  const strategy = DEBT_STRATEGIES[input.strategyName ?? "avalanche"];
  const [recommendedDebtPayment = null] = strategy.rank(input.strategyInput);

  const warnings: string[] = [];
  let recommendation: ScenarioRecommendation;

  if (baselineSafeToSpendCents < 0n) {
    recommendation = "high_risk";
    warnings.push(
      "Baseline safe-to-spend is already negative before this payment — existing obligations are underfunded.",
    );
  } else if (projectedSafeToSpendCents < 0n) {
    recommendation = "wait";
    warnings.push(
      `This payment would take safe-to-spend negative by ${formatCents(-projectedSafeToSpendCents)}.`,
    );
  } else {
    recommendation = "safe_now";
  }

  return {
    baselineSafeToSpendCents,
    projectedSafeToSpendCents,
    recommendedDebtPayment,
    recommendation,
    warnings,
    assumptions: [
      "Debt payoff-date impact and interest-cost impact are not modeled yet; only the immediate cash impact is projected.",
      "This is a projection based on the supplied inputs, not a guarantee.",
    ],
  };
}
