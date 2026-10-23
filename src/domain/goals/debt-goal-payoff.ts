import { estimatePayoff } from "@/domain/debt/payoff";
import type { GoalTrajectory } from "@/types/finance";

export interface LinkedDebtPayoffInput {
  balanceCents: bigint;
  aprBasisPoints: number;
  /** The funding bucket's monthly amount. Not the debt's minimum. */
  monthlyPaymentCents: bigint;
  asOfDate: string;
  targetDate?: string | null;
}

/**
 * Payoff projection for one debt-payoff goal (rules.md Savings and goals #14).
 * The balance and APR come from the linked debt. The payment is the funding
 * bucket's monthly amount. Interest is charged first (Debt #15).
 */
export function projectLinkedDebtPayoff(
  input: LinkedDebtPayoffInput,
): GoalTrajectory {
  const estimate = estimatePayoff({
    balanceCents: input.balanceCents,
    aprBasisPoints: input.aprBasisPoints,
    paymentCents: input.monthlyPaymentCents,
    asOfDate: input.asOfDate,
  });

  if (estimate.status === "paid") {
    return {
      status: "funded",
      projectedCompletionDate: input.asOfDate,
      monthsRemaining: 0,
      remainingCents: 0n,
      recurringCommittedCents: input.monthlyPaymentCents,
      assumptions: estimate.assumptions,
    };
  }

  if (estimate.status === "never") {
    const reason =
      estimate.reason === "payment_does_not_cover_interest"
        ? "The monthly amount does not cover the month's interest, so this projection has no payoff date."
        : "The monthly amount does not pay the debt off within 100 years, so this projection has no payoff date.";
    // A debt this amount never pays off is not on track, target date or not.
    return {
      status: "off_track",
      projectedCompletionDate: null,
      monthsRemaining: null,
      remainingCents: input.balanceCents,
      recurringCommittedCents: input.monthlyPaymentCents,
      assumptions: [reason, ...estimate.assumptions],
    };
  }

  const afterTarget =
    input.targetDate != null && estimate.payoffDate > input.targetDate;

  return {
    status: afterTarget ? "off_track" : "on_track",
    projectedCompletionDate: estimate.payoffDate,
    monthsRemaining: estimate.months,
    remainingCents: input.balanceCents,
    recurringCommittedCents: input.monthlyPaymentCents,
    assumptions: estimate.assumptions,
  };
}
