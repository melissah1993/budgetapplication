import { addDays, formatUtcDate, parseUtcDate } from "@/lib/dates/utc";
import { goalTrajectoryInputSchema } from "@/lib/validation/finance";
import type {
  GoalTrajectoryCategory,
  GoalTrajectoryInput,
  GoalTrajectoryResult,
} from "@/types/finance";
import { projectDebtPayoff } from "@/domain/debt/debt-optimizer";

const DEBT_GOAL_TYPES = new Set(["debt_payoff", "promo_payoff"]);

function ceilDiv(numerator: bigint, denominator: bigint): bigint {
  return (numerator + denominator - 1n) / denominator;
}

function addPeriods(
  asOfDate: string,
  periods: number,
  periodDays: number,
): string {
  return formatUtcDate(addDays(parseUtcDate(asOfDate), periods * periodDays));
}

function classifyAgainstTarget(input: {
  projectedDate: string | null;
  paidOff: boolean;
  targetDate: string | null;
  periodDays: number;
}): GoalTrajectoryCategory {
  if (!input.paidOff || input.projectedDate === null) {
    return "at_risk";
  }
  if (!input.targetDate) {
    return "insufficient_data";
  }

  const projected = parseUtcDate(input.projectedDate).getTime();
  const target = parseUtcDate(input.targetDate).getTime();
  const periodMs = input.periodDays * 24 * 60 * 60 * 1000;

  if (projected < target - periodMs) return "ahead";
  if (projected <= target + periodMs) return "on_track";
  return "behind";
}

function savingsAssumptions(input: GoalTrajectoryInput): string[] {
  return [
    "Recurring funding rate is the linked bucket's realized allocation; the goal does not store its own contribution amount.",
    `Each period is ${input.periodDays} day(s).`,
    "Projected completion is remaining gap divided by the current funding rate (no interest on savings goals).",
    "ahead: projected more than one period before the target date; on_track: within one period either side; behind: later than one period after the target; at_risk: cannot complete at the current rate.",
    "Changing the goal target never changes the funding bucket's allocation.",
  ];
}

function debtAssumptions(input: GoalTrajectoryInput): string[] {
  return [
    "Debt-payoff and promo-payoff forecasts include interest and use debt_rate_history, not only the current APR.",
    "Amortization is delegated to src/domain/debt/debt-optimizer.ts so debt and goal views match for the same debt.",
    "Promo expiration is not applied in this projection; payoff uses balance, APR history, and the funding rate only.",
    `Each period is ${input.periodDays} day(s).`,
    "ahead: projected more than one period before the target date; on_track: within one period either side; behind: later than one period after the target; at_risk: payment does not retire the balance (including when it only covers interest).",
    "Changing the goal target never changes the funding bucket's allocation.",
  ];
}

function withInputs(
  input: GoalTrajectoryInput,
  rest: Omit<GoalTrajectoryResult, "inputs">,
): GoalTrajectoryResult {
  return { ...rest, inputs: input };
}

/**
 * Projects whether a bucket-funded goal is ahead, on track, behind, or at
 * risk of its target date at the current realized funding rate.
 */
export function calculateGoalTrajectory(
  input: GoalTrajectoryInput,
): GoalTrajectoryResult {
  goalTrajectoryInputSchema.parse(input);

  if (DEBT_GOAL_TYPES.has(input.goalType)) {
    return projectDebtGoal(input);
  }
  return projectSavingsGoal(input);
}

function projectSavingsGoal(input: GoalTrajectoryInput): GoalTrajectoryResult {
  const assumptions = savingsAssumptions(input);
  const remaining = input.targetCents - input.currentFundedCents;
  const gapToTargetCents = remaining > 0n ? remaining : 0n;

  if (gapToTargetCents === 0n) {
    return withInputs(input, {
      category: input.targetDate ? "ahead" : "on_track",
      projectedCompletionDate: input.asOfDate,
      gapToTargetCents,
      projectedPayoffDate: null,
      totalInterestCents: null,
      assumptions,
    });
  }

  if (input.fundingRateCentsPerPeriod <= 0n) {
    return withInputs(input, {
      category: "insufficient_data",
      projectedCompletionDate: null,
      gapToTargetCents,
      projectedPayoffDate: null,
      totalInterestCents: null,
      assumptions,
    });
  }

  const periods = Number(
    ceilDiv(gapToTargetCents, input.fundingRateCentsPerPeriod),
  );
  const projectedCompletionDate = addPeriods(
    input.asOfDate,
    periods,
    input.periodDays,
  );
  const category = classifyAgainstTarget({
    projectedDate: projectedCompletionDate,
    paidOff: true,
    targetDate: input.targetDate,
    periodDays: input.periodDays,
  });

  return withInputs(input, {
    category,
    projectedCompletionDate,
    gapToTargetCents,
    projectedPayoffDate: null,
    totalInterestCents: null,
    assumptions,
  });
}

function projectDebtGoal(input: GoalTrajectoryInput): GoalTrajectoryResult {
  const assumptions = debtAssumptions(input);

  if (!input.debt) {
    return withInputs(input, {
      category: "insufficient_data",
      projectedCompletionDate: null,
      gapToTargetCents: 0n,
      projectedPayoffDate: null,
      totalInterestCents: null,
      assumptions,
    });
  }

  const gapToTargetCents = input.debt.balanceCents;

  if (gapToTargetCents === 0n) {
    return withInputs(input, {
      category: input.targetDate ? "ahead" : "on_track",
      projectedCompletionDate: input.asOfDate,
      gapToTargetCents,
      projectedPayoffDate: input.asOfDate,
      totalInterestCents: 0n,
      assumptions,
    });
  }

  if (input.fundingRateCentsPerPeriod <= 0n) {
    return withInputs(input, {
      category: "insufficient_data",
      projectedCompletionDate: null,
      gapToTargetCents,
      projectedPayoffDate: null,
      totalInterestCents: null,
      assumptions,
    });
  }

  const payoff = projectDebtPayoff({
    balanceCents: input.debt.balanceCents,
    currentAprBasisPoints: input.debt.currentAprBasisPoints,
    aprHistory: input.debt.aprHistory,
    paymentCentsPerPeriod: input.fundingRateCentsPerPeriod,
    periodDays: input.periodDays,
    asOfDate: input.asOfDate,
  });

  const category = classifyAgainstTarget({
    projectedDate: payoff.projectedPayoffDate,
    paidOff: payoff.paidOff,
    targetDate: input.targetDate,
    periodDays: input.periodDays,
  });

  return withInputs(input, {
    category,
    projectedCompletionDate: payoff.projectedPayoffDate,
    gapToTargetCents,
    projectedPayoffDate: payoff.projectedPayoffDate,
    totalInterestCents: payoff.totalInterestCents,
    assumptions: [...assumptions, ...payoff.assumptions],
  });
}
