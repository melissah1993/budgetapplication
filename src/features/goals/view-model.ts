import {
  DEBT_PURPOSE_GOAL_TYPES,
  SAVINGS_PURPOSE_GOAL_TYPES,
  isDebtPurposeGoalType,
  isFundingBucketType,
} from "@/domain/goals/bucket-goal-compatibility";
import { formatIsoDate } from "@/lib/dates/format";
import { formatCents } from "@/lib/money/format";
import { centsToDollarInput } from "@/lib/money/parse";
import type { GoalPriority } from "@/lib/validation/goal";
import type {
  BudgetPlan,
  GoalForecast,
  GoalSummary,
  GoalType,
  MoneyCents,
  RequiredMonthlyAllocation,
} from "@/types/finance";
import { goalTrajectoryStatusLabel } from "./trajectory-display";
import type {
  FundingOptionView,
  GoalBadgeView,
  GoalCardView,
  GoalFormValues,
  GoalTypeOption,
  GoalsViewModel,
} from "./types";

/** Page description, shared by the screen and its loading and empty states. */
export const GOALS_DESCRIPTION =
  "What you are working toward, what funds each goal, and where it is projected to land.";

export const DEBT_FORECAST_UNAVAILABLE =
  "Forecast unavailable — debt projections require APR history.";

export const NO_FUNDING_SOURCE = "No funding source";

const GOAL_TYPE_LABELS: Record<GoalType, string> = {
  emergency_fund: "Emergency fund",
  sinking_fund: "Savings goal",
  future_purchase: "Future purchase",
  travel: "Travel",
  home_maintenance: "Home project",
  retirement: "Retirement",
  investment: "Investing",
  custom: "Custom",
  debt_payoff: "Debt payoff",
  promo_payoff: "Promotional balance payoff",
};

/** The types offered when creating a goal, in the order the wizard uses. */
const CREATABLE_TYPES: GoalType[] = [
  "emergency_fund",
  "debt_payoff",
  "sinking_fund",
  "future_purchase",
  "travel",
  "home_maintenance",
  "retirement",
  "custom",
];

const PRIORITY_LABELS: Record<GoalPriority, string> = {
  high: "High priority",
  medium: "Medium priority",
  low: "Low priority",
};

export const PRIORITY_OPTIONS: { value: GoalPriority; label: string }[] = [
  { value: "high", label: "High" },
  { value: "medium", label: "Medium" },
  { value: "low", label: "Low" },
];

/** Stored ranks are integers, lower first; the product shows three tiers. */
export function priorityFromRank(rank: number): GoalPriority {
  if (rank <= 1) return "high";
  if (rank === 2) return "medium";
  return "low";
}

export function goalTypeLabel(goalType: GoalType): string {
  return GOAL_TYPE_LABELS[goalType];
}

/**
 * Type choices for the goal form. A new goal can be any of the usual types.
 * An existing goal can only move within its own kind — savings or debt —
 * because its two stored amounts mean different things for each.
 */
export function goalTypeOptions(current?: GoalType): GoalTypeOption[] {
  const types: readonly GoalType[] =
    current === undefined
      ? CREATABLE_TYPES
      : isDebtPurposeGoalType(current)
        ? DEBT_PURPOSE_GOAL_TYPES
        : SAVINGS_PURPOSE_GOAL_TYPES;
  return types.map((value) => ({ value, label: GOAL_TYPE_LABELS[value] }));
}

/** Values for an empty "Add goal" form. */
export function emptyGoalForm(): GoalFormValues {
  return {
    id: null,
    name: "",
    goalType: "sinking_fund",
    goalAmount: "",
    progressAmount: "0",
    targetDate: "",
    priority: "medium",
    fundingBucketId: null,
    linkedDebtId: null,
  };
}

function progressPercent(current: bigint, target: bigint): number {
  if (target <= 0n) return 0;
  const percent = Number((current * 100n) / target);
  return Math.max(0, Math.min(100, percent));
}

/**
 * The one line describing a goal's projection, or the plain reason there is
 * none. Shared by the dashboard and the Goals tab so they cannot disagree.
 */
export function describeForecast(
  forecast: GoalForecast,
  targetDate: string | null | undefined,
  hasFundingBucket = true,
): string | null {
  if (forecast.status === "unavailable") {
    switch (forecast.reason) {
      case "debt_requires_rate_history":
        return DEBT_FORECAST_UNAVAILABLE;
      case "no_funding_source":
        return "Link a bucket to see a projection.";
      case "paused":
        // Only promise that the bucket keeps its amount when there is one.
        return hasFundingBucket
          ? "No projection while paused. Its bucket keeps its monthly amount."
          : "No projection while paused.";
      case "not_active":
        return null;
    }
  }

  const { trajectory } = forecast;
  if (trajectory.status === "funded") {
    return "The target amount is funded.";
  }
  if (trajectory.projectedCompletionDate === null) {
    const noDate = trajectory.assumptions.find((line) =>
      line.startsWith("The monthly amount does not"),
    );
    return (
      noDate ??
      "A completion date cannot be projected from the current monthly amount."
    );
  }

  const projected = `Projected completion ${formatIsoDate(trajectory.projectedCompletionDate)}`;
  if (trajectory.status === "off_track" && targetDate) {
    return `${projected} — after the target date.`;
  }
  return `${projected}.`;
}

export const REQUIRED_MONTHLY_ASSUMPTION =
  "The amount needed each month assumes equal contributions from today until the target date, with nothing else added.";

/**
 * The monthly amount needed to reach the target date, set beside what the
 * funding bucket gives now. A moved target date changes this line, never the
 * bucket.
 */
export function describeRequiredMonthly(
  required: RequiredMonthlyAllocation | null,
  currentMonthlyCents: MoneyCents | null,
): string | null {
  if (required === null) return null;
  switch (required.status) {
    case "funded":
    case "no_target_date":
      return null;
    case "target_date_passed":
      return `The target date has passed with ${formatCents(required.remainingCents)} still to fund.`;
    case "due_within_a_month":
      return `${formatCents(required.remainingCents)} is still needed, and the target date is less than a month away.`;
    case "required": {
      const months =
        required.months === 1 ? "1 month" : `${required.months} months`;
      const needed = `To reach the target date: ${formatCents(required.requiredMonthlyCents)} / mo for ${months}`;
      return currentMonthlyCents === null
        ? `${needed}. No bucket funds it yet.`
        : `${needed}. Its bucket gives ${formatCents(currentMonthlyCents)} / mo now.`;
    }
  }
}

function badgesFor(goal: GoalSummary): GoalBadgeView[] {
  if (goal.status === "completed") {
    return [{ tone: "success", label: "Completed" }];
  }
  if (goal.status === "cancelled") {
    return [{ tone: "neutral", label: "Archived" }];
  }
  if (goal.status === "paused") {
    return [{ tone: "neutral", label: "Paused" }];
  }

  const badges: GoalBadgeView[] = [];
  if (goal.forecast.status === "available") {
    const { status } = goal.forecast.trajectory;
    badges.push({
      tone: status === "off_track" ? "warning" : "success",
      label: goalTrajectoryStatusLabel(status),
    });
    badges.push({ tone: "info", label: "Projection" });
  } else if (goal.forecast.reason === "debt_requires_rate_history") {
    badges.push({ tone: "neutral", label: "Forecast unavailable" });
  }

  if (goal.fundingBuckets.length === 0) {
    badges.push({ tone: "warning", label: NO_FUNDING_SOURCE });
  }
  if (goal.amounts.kind === "savings" && goal.amounts.fundedCents === 0n) {
    badges.push({ tone: "neutral", label: "Not started" });
  }
  return badges;
}

function toCard(goal: GoalSummary): GoalCardView {
  const funding = goal.fundingBuckets[0] ?? null;
  const fundingLabel = funding
    ? `Funded by ${funding.bucketName} · ${formatCents(funding.recurringCommittedCents)} / mo`
    : NO_FUNDING_SOURCE;

  const requiredLabel = describeRequiredMonthly(
    goal.requiredMonthly,
    funding?.recurringCommittedCents ?? null,
  );

  const { amounts } = goal;
  // A linked debt goal shows that debt's balance. The stored starting
  // balance stays on the goal and is not the figure on the card.
  const startingBalance =
    amounts.kind === "debt"
      ? `Starting balance ${formatCents(amounts.startingBalanceCents)}`
      : "";
  const amountLabel = goal.linkedDebt
    ? `Balance ${formatCents(goal.linkedDebt.balanceCents)} on ${goal.linkedDebt.name}`
    : amounts.kind === "debt"
      ? amounts.paidDownCents > 0n
        ? `${formatCents(amounts.paidDownCents)} paid · ${startingBalance}`
        : startingBalance
      : `${formatCents(amounts.fundedCents)} / ${formatCents(amounts.targetCents)}`;

  return {
    id: goal.id,
    name: goal.name,
    typeLabel: GOAL_TYPE_LABELS[goal.goalType],
    kind: amounts.kind,
    status: goal.status,
    priorityLabel: PRIORITY_LABELS[priorityFromRank(goal.priority)],
    badges: badgesFor(goal),
    amountLabel,
    progress:
      amounts.kind === "debt"
        ? null
        : progressPercent(amounts.fundedCents, amounts.targetCents),
    fundingLabel,
    fundingBucketName: funding?.bucketName ?? null,
    forecastLabel: describeForecast(
      goal.forecast,
      goal.targetDate,
      funding !== null,
    ),
    requiredLabel,
    targetDateLabel: goal.targetDate
      ? `Target date ${formatIsoDate(goal.targetDate)}`
      : "No target date",
    assumptions: [
      ...(goal.forecast.status === "available"
        ? goal.forecast.trajectory.assumptions
        : []),
      ...(requiredLabel !== null && goal.requiredMonthly?.status === "required"
        ? [REQUIRED_MONTHLY_ASSUMPTION]
        : []),
    ],
    form: {
      id: goal.id,
      name: goal.name,
      goalType: goal.goalType,
      goalAmount: centsToDollarInput(
        amounts.kind === "debt"
          ? amounts.startingBalanceCents
          : amounts.targetCents,
      ),
      progressAmount: centsToDollarInput(
        amounts.kind === "debt" ? amounts.paidDownCents : amounts.fundedCents,
      ),
      targetDate: goal.targetDate ?? "",
      priority: priorityFromRank(goal.priority),
      fundingBucketId: funding?.bucketId ?? null,
      linkedDebtId: goal.linkedDebtId ?? null,
    },
  };
}

function toFundingOptions(plan: BudgetPlan): FundingOptionView[] {
  return plan.buckets
    .filter((bucket) => isFundingBucketType(bucket.bucketType))
    .map((bucket) => ({
      id: bucket.id,
      name: bucket.name,
      bucketType: bucket.bucketType,
      monthly: formatCents(bucket.plannedCents),
      fundsGoalId: bucket.fundedGoal?.id ?? null,
      fundsGoalName: bucket.fundedGoal?.name ?? null,
    }));
}

/**
 * Turns every goal and the month's plan into display strings. Goals keep the
 * order they arrive in (highest priority first) within each section.
 */
export function buildGoalsViewModel(
  goals: GoalSummary[],
  plan: BudgetPlan,
  debtOptions: { id: string; name: string }[] = [],
): GoalsViewModel {
  const cards = goals.map(toCard);
  return {
    open: cards.filter(
      (card) => card.status === "active" || card.status === "paused",
    ),
    completed: cards.filter((card) => card.status === "completed"),
    archived: cards.filter((card) => card.status === "cancelled"),
    fundingOptions: toFundingOptions(plan),
    debtOptions,
  };
}
