import type {
  SafeToSpendAssessment,
  SafeToSpendRequirement,
} from "@/domain/cash-flow/safe-to-spend-readiness";
import { formatGoalTrajectory } from "@/features/goals/trajectory-display";
import {
  DEBT_FORECAST_UNAVAILABLE,
  NO_FUNDING_SOURCE,
} from "@/features/goals/view-model";
import { formatIsoDate } from "@/lib/dates/format";
import { formatCents } from "@/lib/money/format";
import type {
  BucketType,
  BudgetRemainingResult,
  GoalSummary,
} from "@/types/finance";
import type {
  BudgetView,
  DashboardViewModel,
  GoalView,
  SafeToSpendView,
} from "./types";

const REQUIREMENT_LABELS: Record<SafeToSpendRequirement, string> = {
  spendable_account: "A checking or cash account with its current balance",
  upcoming_paycheck: "Your next paycheck date",
  recurring_bills: "Your recurring bills",
};

/** `goal` buckets are savings-purpose; the plan view groups them as savings. */
const BUCKET_TYPE_LABELS: Record<BucketType, string> = {
  essential: "Essential",
  discretionary: "Discretionary",
  debt: "Debt",
  savings: "Savings",
  goal: "Savings",
};

export { DEBT_FORECAST_UNAVAILABLE };

function toSafeToSpendView(assessment: SafeToSpendAssessment): SafeToSpendView {
  if (assessment.status === "unavailable") {
    return {
      status: "unavailable",
      missing: assessment.missing.map(
        (requirement) => REQUIREMENT_LABELS[requirement],
      ),
    };
  }
  if (assessment.status === "withheld") {
    return { status: "withheld" };
  }

  const { result } = assessment;
  return {
    status: "available",
    amount: formatCents(result.amountCents),
    nextPaycheckDate: formatIsoDate(
      result.nextPaycheckDate ?? result.horizonEnd.slice(0, 10),
    ),
    lineItems: result.lineItems.map((item, index) => ({
      key: `${index}-${item.type}`,
      label: item.label,
      amount: formatCents(item.amountCents),
    })),
    warnings: result.warnings,
    assumptions: result.assumptions,
  };
}

function toBudgetView(
  setupIncomplete: boolean,
  budget: BudgetRemainingResult | null,
): BudgetView {
  if (setupIncomplete || budget === null) {
    return { status: "setup_incomplete" };
  }
  if (budget.buckets.length === 0) {
    return { status: "no_buckets" };
  }

  // With nothing spent, "remaining" equals the plan. Showing it would present
  // a target as a measurement, so it stays out until spending is recorded.
  const tracking = budget.hasSpendActivity;
  return {
    status: tracking ? "tracking" : "planned",
    totalPlanned: formatCents(budget.totalPlannedCents),
    discretionaryRemaining: tracking
      ? formatCents(budget.discretionaryRemainingCents)
      : null,
    buckets: budget.buckets.map((bucket) => ({
      id: bucket.bucketId,
      name: bucket.name,
      typeLabel: BUCKET_TYPE_LABELS[bucket.bucketType],
      planned: formatCents(bucket.plannedCents),
      remaining: tracking ? formatCents(bucket.remainingCents) : null,
    })),
  };
}

function progressPercent(current: bigint, target: bigint): number {
  if (target <= 0n) return 0;
  const percent = Number((current * 100n) / target);
  return Math.max(0, Math.min(100, percent));
}

function toGoalView(goal: GoalSummary): GoalView {
  const fundingLabel =
    goal.fundingBuckets.length > 0
      ? `Funded by ${goal.fundingBuckets.map((bucket) => bucket.bucketName).join(", ")}`
      : NO_FUNDING_SOURCE;

  // A debt goal is a balance to eliminate, not an amount to accumulate. Show
  // it as that, with no progress bar — a real payoff picture needs the
  // current balance and interest — and say plainly that no forecast exists.
  if (goal.amounts.kind === "debt") {
    const { startingBalanceCents, paidDownCents } = goal.amounts;
    const startingBalance = `Starting balance ${formatCents(startingBalanceCents)}`;
    return {
      id: goal.id,
      name: goal.name,
      amountLabel:
        paidDownCents > 0n
          ? `${formatCents(paidDownCents)} paid · ${startingBalance}`
          : startingBalance,
      progress: null,
      fundingLabel,
      forecastLabel: DEBT_FORECAST_UNAVAILABLE,
    };
  }

  const { fundedCents, targetCents } = goal.amounts;
  return {
    id: goal.id,
    name: goal.name,
    amountLabel: `${formatCents(fundedCents)} / ${formatCents(targetCents)}`,
    progress: progressPercent(fundedCents, targetCents),
    fundingLabel,
    // An unfunded goal has no projection; its funding label already says why.
    forecastLabel:
      goal.forecast.status === "available"
        ? formatGoalTrajectory(goal.forecast.trajectory)
        : null,
  };
}

/**
 * Turns the dashboard's computed inputs into display strings. Every decision
 * about what may be shown as a number lives here, not in the component.
 */
export function buildDashboardViewModel(input: {
  setupIncomplete: boolean;
  safeToSpend: SafeToSpendAssessment;
  /** Null when setup is incomplete — there is no plan to read yet. */
  budget: BudgetRemainingResult | null;
  goals: GoalSummary[];
}): DashboardViewModel {
  return {
    setupIncomplete: input.setupIncomplete,
    safeToSpend: toSafeToSpendView(input.safeToSpend),
    budget: toBudgetView(input.setupIncomplete, input.budget),
    goals: input.goals.map(toGoalView),
  };
}
