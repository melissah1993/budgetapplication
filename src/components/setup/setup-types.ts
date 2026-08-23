/**
 * Sprint 1A — First-run Financial Setup
 *
 * Prototype data model for the onboarding "flight plan".
 * Money is kept in whole-dollar numbers here for the prototype only; the
 * backend is expected to persist integer cents (bigint) — see assumptions
 * in the review/summary comments. No financial calculation logic lives here.
 */

import {
  bucketMayFundGoal,
  isDebtPurposeGoalType,
} from "@/domain/goals/bucket-goal-compatibility";
import { formatIsoDate } from "@/lib/dates/format";
import type { GoalType as CanonicalGoalType } from "@/types/finance";

export type BucketType = "essential" | "discretionary" | "savings" | "debt";

export type LimitMode = "none" | "soft" | "hard";

export interface Bucket {
  id: string;
  name: string;
  /** Monthly target in whole dollars (prototype). */
  monthlyTarget: number;
  type: BucketType;
  limitMode: LimitMode;
  /** True when created via "Add custom bucket". */
  custom: boolean;
  /** Whether this bucket is included in the plan. */
  selected: boolean;
}

export type GoalType =
  | "emergency_fund"
  | "debt_payoff"
  | "savings"
  | "future_purchase"
  | "travel"
  | "home_project"
  | "retirement"
  | "custom";

export type Priority = "high" | "medium" | "low";

export interface Goal {
  id: string;
  name: string;
  type: GoalType;
  /** Target amount in whole dollars. Debt payoff conceptually targets $0. */
  targetAmount: number;
  /** Current progress in whole dollars, where applicable. */
  currentAmount: number;
  /** ISO date (YYYY-MM-DD) or empty when not set. */
  targetDate: string;
  priority: Priority;
  /** Client id of the selected funding bucket, if any. */
  fundingBucketId: string | null;
}

export interface SetupState {
  buckets: Bucket[];
  goals: Goal[];
  /** Highest step index the user has reached (for stepper affordances). */
  furthestStep: number;
}

export const BUCKET_TYPE_LABELS: Record<BucketType, string> = {
  essential: "Essential",
  discretionary: "Discretionary",
  savings: "Savings",
  debt: "Debt",
};

export const BUCKET_TYPE_ORDER: BucketType[] = [
  "essential",
  "discretionary",
  "savings",
  "debt",
];

/** Primer Label variant per bucket type (tokens only, via variant). */
export const BUCKET_TYPE_VARIANT: Record<
  BucketType,
  "accent" | "success" | "attention" | "danger" | "secondary"
> = {
  essential: "accent",
  discretionary: "secondary",
  savings: "success",
  debt: "danger",
};

export const GOAL_TYPE_LABELS: Record<GoalType, string> = {
  emergency_fund: "Emergency Fund",
  debt_payoff: "Debt Payoff",
  savings: "Savings Goal",
  future_purchase: "Future Purchase",
  travel: "Travel",
  home_project: "Home Project",
  retirement: "Retirement / Investing",
  custom: "Custom",
};

export const GOAL_TYPE_ORDER: GoalType[] = [
  "emergency_fund",
  "debt_payoff",
  "savings",
  "future_purchase",
  "travel",
  "home_project",
  "retirement",
  "custom",
];

export const PRIORITY_LABELS: Record<Priority, string> = {
  high: "High",
  medium: "Medium",
  low: "Low",
};

export const PRIORITY_VARIANT: Record<
  Priority,
  "danger" | "attention" | "secondary"
> = {
  high: "danger",
  medium: "attention",
  low: "secondary",
};

/** A goal type where a starting/current balance makes sense. */
export function goalTracksCurrentAmount(type: GoalType): boolean {
  return !isDebtWizardGoal(type);
}

let idCounter = 0;
export function nextId(prefix: string): string {
  idCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${idCounter}`;
}

/**
 * Starter buckets offered on first run. These are suggestions only — the user
 * can deselect, rename, retarget, or add their own. Targets are synthetic.
 */
export const STARTER_BUCKETS: Omit<Bucket, "id">[] = [
  {
    name: "Housing",
    monthlyTarget: 1800,
    type: "essential",
    limitMode: "hard",
    custom: false,
    selected: true,
  },
  {
    name: "Utilities",
    monthlyTarget: 220,
    type: "essential",
    limitMode: "none",
    custom: false,
    selected: true,
  },
  {
    name: "Transportation",
    monthlyTarget: 260,
    type: "essential",
    limitMode: "none",
    custom: false,
    selected: true,
  },
  {
    name: "Groceries",
    monthlyTarget: 650,
    type: "essential",
    limitMode: "soft",
    custom: false,
    selected: true,
  },
  {
    name: "Dining & Coffee",
    monthlyTarget: 300,
    type: "discretionary",
    limitMode: "soft",
    custom: false,
    selected: true,
  },
  {
    name: "Entertainment",
    monthlyTarget: 150,
    type: "discretionary",
    limitMode: "soft",
    custom: false,
    selected: false,
  },
  {
    name: "Shopping",
    monthlyTarget: 200,
    type: "discretionary",
    limitMode: "soft",
    custom: false,
    selected: false,
  },
  {
    name: "Personal Care",
    monthlyTarget: 80,
    type: "discretionary",
    limitMode: "none",
    custom: false,
    selected: false,
  },
  {
    name: "Health & Fitness",
    monthlyTarget: 120,
    type: "essential",
    limitMode: "none",
    custom: false,
    selected: true,
  },
  {
    name: "Subscriptions",
    monthlyTarget: 60,
    type: "discretionary",
    limitMode: "soft",
    custom: false,
    selected: true,
  },
  {
    name: "Savings",
    monthlyTarget: 400,
    type: "savings",
    limitMode: "none",
    custom: false,
    selected: true,
  },
  {
    name: "Debt Payments",
    monthlyTarget: 250,
    type: "debt",
    limitMode: "none",
    custom: false,
    selected: true,
  },
  {
    name: "Travel",
    monthlyTarget: 200,
    type: "savings",
    limitMode: "none",
    custom: false,
    selected: true,
  },
  {
    name: "Family & Gifts",
    monthlyTarget: 120,
    type: "discretionary",
    limitMode: "none",
    custom: false,
    selected: false,
  },
  {
    name: "Home Maintenance",
    monthlyTarget: 150,
    type: "essential",
    limitMode: "none",
    custom: false,
    selected: false,
  },
  {
    name: "Miscellaneous",
    monthlyTarget: 100,
    type: "discretionary",
    limitMode: "none",
    custom: false,
    selected: false,
  },
];

/** Wizard goal types map onto the persisted goal_type enum. */
export const WIZARD_GOAL_TYPE_TO_CANONICAL: Record<
  GoalType,
  CanonicalGoalType
> = {
  emergency_fund: "emergency_fund",
  debt_payoff: "debt_payoff",
  savings: "sinking_fund",
  future_purchase: "future_purchase",
  travel: "travel",
  home_project: "home_maintenance",
  retirement: "retirement",
  custom: "custom",
};

/**
 * Debt-purpose classification defers to the domain so the wizard cannot drift
 * from the rule that gates debt forecasting (rules.md Savings and goals #14).
 * Adding a debt-purpose type to `WIZARD_GOAL_TYPE_TO_CANONICAL` is enough —
 * no UI-side list needs updating.
 */
export function isDebtWizardGoal(type: GoalType): boolean {
  return isDebtPurposeGoalType(WIZARD_GOAL_TYPE_TO_CANONICAL[type]);
}

export function compatibleFundingBuckets(
  goalType: GoalType,
  buckets: Bucket[],
): Bucket[] {
  const canonical = WIZARD_GOAL_TYPE_TO_CANONICAL[goalType];
  return buckets.filter(
    (bucket) => bucket.selected && bucketMayFundGoal(bucket.type, canonical),
  );
}

export const GOAL_TYPE_DEFAULT_PRIORITY: Record<GoalType, Priority> = {
  emergency_fund: "high",
  debt_payoff: "high",
  savings: "medium",
  future_purchase: "medium",
  travel: "low",
  home_project: "medium",
  retirement: "medium",
  custom: "medium",
};

/** Synthetic seed goals shown so the flow communicates the required data. */
export const STARTER_GOALS: Omit<Goal, "id">[] = [
  {
    name: "Emergency Fund",
    type: "emergency_fund",
    targetAmount: 72000,
    currentAmount: 24000,
    targetDate: "",
    priority: "high",
    fundingBucketId: null,
  },
  {
    name: "Wedding Travel",
    type: "travel",
    targetAmount: 2000,
    currentAmount: 0,
    targetDate: "2026-09-01",
    priority: "medium",
    fundingBucketId: null,
  },
  {
    name: "Pay Off Credit Card",
    type: "debt_payoff",
    targetAmount: 0,
    currentAmount: 3400,
    targetDate: "",
    priority: "high",
    fundingBucketId: null,
  },
];

export function buildInitialState(): SetupState {
  return {
    buckets: STARTER_BUCKETS.map((b) => ({ ...b, id: nextId("bucket") })),
    goals: STARTER_GOALS.map((g) => ({ ...g, id: nextId("goal") })),
    furthestStep: 0,
  };
}

/** USD formatter for the prototype (whole-dollar display). */
export function formatUSD(amount: number, opts?: { cents?: boolean }): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: opts?.cents ? 2 : 0,
    maximumFractionDigits: opts?.cents ? 2 : 0,
  }).format(Number.isFinite(amount) ? amount : 0);
}

export function formatTargetDate(iso: string): string {
  if (!iso) return "No target date";
  const formatted = formatIsoDate(iso);
  // formatIsoDate echoes unparseable input; the wizard prefers the empty-state
  // wording for a malformed target date.
  return formatted === iso ? "No target date" : formatted;
}
