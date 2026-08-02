import { DEBT_STRATEGIES } from "./rank-debts";
import type { DebtRecommendation, DebtStrategyInput } from "./rank-debts";

export type { DebtRecommendation, DebtStrategyInput } from "./rank-debts";

/**
 * Recommends where to direct the next extra debt payment. Delegates to the
 * pluggable strategy registry in rank-debts.ts rather than hard-coding one
 * ordering (docs/architecture.md, docs/rules.md).
 */
export function recommendNextDebtPayment(
  input: DebtStrategyInput,
  strategyName: keyof typeof DEBT_STRATEGIES = "avalanche",
): DebtRecommendation | null {
  if (input.debts.length === 0 || input.extraPaymentCents <= 0n) {
    return null;
  }

  const strategy = DEBT_STRATEGIES[strategyName];
  const [topRecommendation] = strategy.rank(input);
  return topRecommendation ?? null;
}
