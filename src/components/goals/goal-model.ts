/**
 * Sprint 1B — Goal Management
 *
 * Client-side model for the Goals management screen. Money is kept in
 * whole-dollar numbers for this prototype (consistent with first-run setup);
 * the backend is expected to persist integer cents (bigint).
 *
 * Progress toward a goal is user-entered here. Once transaction import and
 * automated contributions land, `currentAmount` will be derived from real
 * ledger activity rather than typed in.
 */

import {
  type GoalType,
  type Priority,
  GOAL_TYPE_LABELS,
  GOAL_TYPE_ORDER,
  PRIORITY_LABELS,
  PRIORITY_VARIANT,
  goalTracksCurrentAmount,
  formatUSD,
  formatTargetDate,
  nextId,
} from "@/components/setup/setup-types";

export {
  type GoalType,
  type Priority,
  GOAL_TYPE_LABELS,
  GOAL_TYPE_ORDER,
  PRIORITY_LABELS,
  PRIORITY_VARIANT,
  goalTracksCurrentAmount,
  formatUSD,
  formatTargetDate,
  nextId,
};

export type GoalStatus = "active" | "paused" | "completed";

export const GOAL_STATUS_LABELS: Record<GoalStatus, string> = {
  active: "Active",
  paused: "Paused",
  completed: "Completed",
};

export const GOAL_STATUS_VARIANT: Record<
  GoalStatus,
  "success" | "attention" | "done"
> = {
  active: "success",
  paused: "attention",
  completed: "done",
};

export interface ManagedGoal {
  id: string;
  name: string;
  type: GoalType;
  /** Target amount in whole dollars. Debt payoff conceptually targets $0. */
  targetAmount: number;
  /** Progress in whole dollars (user-entered for now). */
  currentAmount: number;
  /** Committed monthly contribution in whole dollars. */
  monthlyContribution: number;
  /** ISO date (YYYY-MM-DD) or empty when not set. */
  targetDate: string;
  priority: Priority;
  status: GoalStatus;
}

const PRIORITY_RANK: Record<Priority, number> = { high: 0, medium: 1, low: 2 };
const STATUS_RANK: Record<GoalStatus, number> = {
  active: 0,
  paused: 1,
  completed: 2,
};

export const PRIORITY_ORDER: Priority[] = ["high", "medium", "low"];

/** Synthetic starting data so the screen communicates real structure. */
const SEED_GOALS: Omit<ManagedGoal, "id">[] = [
  {
    name: "Emergency Fund",
    type: "emergency_fund",
    targetAmount: 18000,
    currentAmount: 11400,
    monthlyContribution: 600,
    targetDate: "2026-06-01",
    priority: "high",
    status: "active",
  },
  {
    name: "Pay Off Credit Card",
    type: "debt_payoff",
    targetAmount: 0,
    currentAmount: 3400,
    monthlyContribution: 400,
    targetDate: "",
    priority: "high",
    status: "active",
  },
  {
    name: "Japan Trip",
    type: "travel",
    targetAmount: 6000,
    currentAmount: 2100,
    monthlyContribution: 300,
    targetDate: "2026-10-01",
    priority: "medium",
    status: "active",
  },
  {
    name: "New Laptop",
    type: "future_purchase",
    targetAmount: 2400,
    currentAmount: 2400,
    monthlyContribution: 0,
    targetDate: "2025-12-01",
    priority: "low",
    status: "completed",
  },
  {
    name: "Kitchen Remodel",
    type: "home_project",
    targetAmount: 15000,
    currentAmount: 1200,
    monthlyContribution: 0,
    targetDate: "2027-05-01",
    priority: "low",
    status: "paused",
  },
];

export function buildSeedGoals(): ManagedGoal[] {
  return SEED_GOALS.map((g) => ({ ...g, id: nextId("goal") }));
}

export function makeEmptyGoal(): ManagedGoal {
  return {
    id: nextId("goal"),
    name: "",
    type: "savings",
    targetAmount: 1000,
    currentAmount: 0,
    monthlyContribution: 100,
    targetDate: "",
    priority: "medium",
    status: "active",
  };
}

/**
 * Progress percentage for a goal.
 * - Savings-style goals: currentAmount / targetAmount.
 * - Debt payoff: currentAmount is the balance remaining; there is no clean
 *   "percent paid" without an original balance, so we report 0 unless it has
 *   reached $0 (completed). We surface the remaining balance instead.
 */
export function goalProgressPct(goal: ManagedGoal): number {
  if (goal.status === "completed") return 100;
  if (goal.type === "debt_payoff") {
    return goal.currentAmount <= 0 ? 100 : 0;
  }
  if (goal.targetAmount <= 0) return 0;
  return Math.min(
    100,
    Math.round((goal.currentAmount / goal.targetAmount) * 100),
  );
}

/** Whole dollars still needed to reach the target (savings-style goals). */
export function amountRemaining(goal: ManagedGoal): number {
  if (goal.type === "debt_payoff") return Math.max(0, goal.currentAmount);
  return Math.max(0, goal.targetAmount - goal.currentAmount);
}

/** Estimated months to reach the goal at the committed contribution. */
export function monthsToTarget(goal: ManagedGoal): number | null {
  if (goal.monthlyContribution <= 0) return null;
  const remaining = amountRemaining(goal);
  if (remaining <= 0) return 0;
  return Math.ceil(remaining / goal.monthlyContribution);
}

export function totalMonthlyCommitted(goals: ManagedGoal[]): number {
  return goals
    .filter((g) => g.status === "active")
    .reduce(
      (sum, g) =>
        sum +
        (Number.isFinite(g.monthlyContribution) ? g.monthlyContribution : 0),
      0,
    );
}

/** Sort by status (active first), then priority, then name. */
export function sortGoals(goals: ManagedGoal[]): ManagedGoal[] {
  return [...goals].sort((a, b) => {
    if (STATUS_RANK[a.status] !== STATUS_RANK[b.status]) {
      return STATUS_RANK[a.status] - STATUS_RANK[b.status];
    }
    if (PRIORITY_RANK[a.priority] !== PRIORITY_RANK[b.priority]) {
      return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
    }
    return a.name.localeCompare(b.name);
  });
}

export interface GoalValidation {
  name?: string;
  targetAmount?: string;
  currentAmount?: string;
  monthlyContribution?: string;
}

export function validateGoal(
  draft: ManagedGoal,
  others: ManagedGoal[],
): GoalValidation {
  const errors: GoalValidation = {};
  const name = draft.name.trim();
  const isDebt = draft.type === "debt_payoff";
  const tracksCurrent = goalTracksCurrentAmount(draft.type);

  if (name.length === 0) {
    errors.name = "Give this goal a name";
  } else if (
    others.some(
      (g) =>
        g.id !== draft.id && g.name.trim().toLowerCase() === name.toLowerCase(),
    )
  ) {
    errors.name = "A goal with this name already exists";
  }

  if (!isDebt) {
    if (!Number.isFinite(draft.targetAmount) || draft.targetAmount <= 0) {
      errors.targetAmount = "Set a target above $0";
    }
  }

  if (!Number.isFinite(draft.currentAmount) || draft.currentAmount < 0) {
    errors.currentAmount = "Enter $0 or more";
  } else if (
    tracksCurrent &&
    draft.targetAmount > 0 &&
    draft.currentAmount > draft.targetAmount
  ) {
    errors.currentAmount = "Saved amount can't exceed the target";
  }

  if (
    !Number.isFinite(draft.monthlyContribution) ||
    draft.monthlyContribution < 0
  ) {
    errors.monthlyContribution = "Enter $0 or more";
  }

  return errors;
}

export function isGoalValid(errors: GoalValidation): boolean {
  return Object.keys(errors).length === 0;
}
