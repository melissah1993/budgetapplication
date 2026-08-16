/**
 * Sprint 1A — First-run Financial Setup
 *
 * Prototype data model for the onboarding "flight plan".
 * Money is kept in whole-dollar numbers here for the prototype only; the
 * backend is expected to persist integer cents (bigint) — see assumptions
 * in the review/summary comments. No financial calculation logic lives here
 * (forecasting lives in ./forecast).
 *
 * Product hierarchy: Income → Buckets → Goals → Forecasts.
 *
 * A BUCKET is a recurring monthly allocation ("what should my money do this
 * month?"). A GOAL is a longer-term outcome ("what am I trying to accomplish,
 * and by when?"). Goals are FUNDED BY buckets — the bucket is the single
 * source of the recurring contribution, so goals never carry their own monthly
 * amount.
 */

/** How a bucket's money behaves each month. */
export type BucketPurpose = "spending" | "savings" | "debt";

/** Only meaningful for spending buckets. */
export type SpendingType = "essential" | "discretionary";

export type LimitMode = "none" | "soft" | "hard";

export interface Bucket {
  id: string;
  name: string;
  /** Monthly target in whole dollars (prototype). */
  monthlyTarget: number;
  purpose: BucketPurpose;
  /** Spending classification — only used when purpose === "spending". */
  spendingType: SpendingType;
  /** Spending guardrail — only used when purpose === "spending". */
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
  /** REQUIRED (UI): the bucket that funds this goal. Null until chosen. */
  fundFromBucketId: string | null;
  /** Debt payoff only: annual percentage rate (editable, e.g. 9 = 9%). */
  apr: number;
  /** Debt payoff only: minimum monthly payment in whole dollars. */
  minimumPayment: number;
}

export interface SetupState {
  buckets: Bucket[];
  goals: Goal[];
  /** Highest step index the user has reached (for stepper affordances). */
  furthestStep: number;
}

/* ---- Purpose presentation ---- */

export const PURPOSE_LABELS: Record<BucketPurpose, string> = {
  spending: "Spending",
  savings: "Savings",
  debt: "Debt",
};

export const PURPOSE_ORDER: BucketPurpose[] = ["spending", "savings", "debt"];

/** Primer Label variant per purpose (tokens only, via variant). */
export const PURPOSE_VARIANT: Record<
  BucketPurpose,
  "accent" | "success" | "danger"
> = {
  spending: "accent",
  savings: "success",
  debt: "danger",
};

export const SPENDING_TYPE_LABELS: Record<SpendingType, string> = {
  essential: "Essential",
  discretionary: "Discretionary",
};

export const SPENDING_TYPE_ORDER: SpendingType[] = [
  "essential",
  "discretionary",
];

export const LIMIT_LABELS: Record<LimitMode, string> = {
  none: "No limit",
  soft: "Soft limit",
  hard: "Hard limit",
};

/* ---- Legacy flat bucket taxonomy ----
 * The Budgets management screen (post-onboarding) models a bucket with a
 * single flat type rather than the wizard's purpose + spendingType split.
 * These exports back that screen; the setup wizard uses BucketPurpose above.
 */
export type BucketType =
  | "essential"
  | "discretionary"
  | "savings"
  | "debt"
  | "goal";

export const BUCKET_TYPE_LABELS: Record<BucketType, string> = {
  essential: "Essential",
  discretionary: "Discretionary",
  savings: "Savings",
  debt: "Debt",
  goal: "Goal",
};

export const BUCKET_TYPE_ORDER: BucketType[] = [
  "essential",
  "discretionary",
  "savings",
  "debt",
  "goal",
];

export const BUCKET_TYPE_VARIANT: Record<
  BucketType,
  "accent" | "secondary" | "success" | "danger" | "done"
> = {
  essential: "accent",
  discretionary: "secondary",
  savings: "success",
  debt: "danger",
  goal: "done",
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

/** A goal type where a starting/current amount makes sense. */
export function goalTracksCurrentAmount(type: GoalType): boolean {
  return type !== "debt_payoff";
}

/**
 * Which bucket purpose can fund a given goal. Debt payoff goals draw from Debt
 * buckets; every other (savings-style) goal draws from Savings buckets.
 * Spending buckets never fund goals.
 */
export function compatiblePurposeForGoal(type: GoalType): BucketPurpose {
  return type === "debt_payoff" ? "debt" : "savings";
}

export function compatibleBucketsForGoal(
  type: GoalType,
  buckets: Bucket[],
): Bucket[] {
  const purpose = compatiblePurposeForGoal(type);
  return buckets.filter((b) => b.selected && b.purpose === purpose);
}

export interface PurposeTotals {
  spending: number;
  savings: number;
  debt: number;
  essential: number;
  discretionary: number;
  total: number;
}

/** Sum monthly allocations by purpose (pass the buckets you want counted). */
export function sumByPurpose(buckets: Bucket[]): PurposeTotals {
  const totals: PurposeTotals = {
    spending: 0,
    savings: 0,
    debt: 0,
    essential: 0,
    discretionary: 0,
    total: 0,
  };
  for (const b of buckets) {
    const amt = b.monthlyTarget || 0;
    totals[b.purpose] += amt;
    totals.total += amt;
    if (b.purpose === "spending") totals[b.spendingType] += amt;
  }
  return totals;
}

let idCounter = 0;
export function nextId(prefix: string): string {
  idCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${idCounter}`;
}

/**
 * Starter buckets offered on first run. These are suggestions only — the user
 * can deselect, rename, retarget, or add their own. Targets are synthetic.
 * `spendingType` / `limitMode` are ignored for savings and debt purposes.
 */
export const STARTER_BUCKETS: Omit<Bucket, "id">[] = [
  {
    name: "Housing",
    monthlyTarget: 1800,
    purpose: "spending",
    spendingType: "essential",
    limitMode: "hard",
    custom: false,
    selected: true,
  },
  {
    name: "Utilities",
    monthlyTarget: 220,
    purpose: "spending",
    spendingType: "essential",
    limitMode: "none",
    custom: false,
    selected: true,
  },
  {
    name: "Transportation",
    monthlyTarget: 260,
    purpose: "spending",
    spendingType: "essential",
    limitMode: "none",
    custom: false,
    selected: true,
  },
  {
    name: "Groceries",
    monthlyTarget: 650,
    purpose: "spending",
    spendingType: "essential",
    limitMode: "soft",
    custom: false,
    selected: true,
  },
  {
    name: "Dining & Coffee",
    monthlyTarget: 300,
    purpose: "spending",
    spendingType: "discretionary",
    limitMode: "soft",
    custom: false,
    selected: true,
  },
  {
    name: "Entertainment",
    monthlyTarget: 150,
    purpose: "spending",
    spendingType: "discretionary",
    limitMode: "soft",
    custom: false,
    selected: false,
  },
  {
    name: "Shopping",
    monthlyTarget: 200,
    purpose: "spending",
    spendingType: "discretionary",
    limitMode: "soft",
    custom: false,
    selected: false,
  },
  {
    name: "Personal Care",
    monthlyTarget: 80,
    purpose: "spending",
    spendingType: "discretionary",
    limitMode: "none",
    custom: false,
    selected: false,
  },
  {
    name: "Health & Fitness",
    monthlyTarget: 120,
    purpose: "spending",
    spendingType: "essential",
    limitMode: "none",
    custom: false,
    selected: true,
  },
  {
    name: "Subscriptions",
    monthlyTarget: 60,
    purpose: "spending",
    spendingType: "discretionary",
    limitMode: "soft",
    custom: false,
    selected: true,
  },
  {
    name: "Emergency Savings",
    monthlyTarget: 2000,
    purpose: "savings",
    spendingType: "essential",
    limitMode: "none",
    custom: false,
    selected: true,
  },
  {
    name: "Travel Savings",
    monthlyTarget: 500,
    purpose: "savings",
    spendingType: "essential",
    limitMode: "none",
    custom: false,
    selected: true,
  },
  {
    name: "Debt Payoff",
    monthlyTarget: 3000,
    purpose: "debt",
    spendingType: "essential",
    limitMode: "none",
    custom: false,
    selected: true,
  },
  {
    name: "Family & Gifts",
    monthlyTarget: 120,
    purpose: "spending",
    spendingType: "discretionary",
    limitMode: "none",
    custom: false,
    selected: false,
  },
  {
    name: "Home Maintenance",
    monthlyTarget: 150,
    purpose: "spending",
    spendingType: "essential",
    limitMode: "none",
    custom: false,
    selected: false,
  },
  {
    name: "Miscellaneous",
    monthlyTarget: 100,
    purpose: "spending",
    spendingType: "discretionary",
    limitMode: "none",
    custom: false,
    selected: false,
  },
];

/** Sensible default priority when a user adds a brand-new goal of each kind. */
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

/**
 * Synthetic seed goals shown so the flow communicates the required data.
 * `fundFromName` is resolved to a concrete bucket id in buildInitialState.
 */
interface StarterGoal extends Omit<Goal, "id" | "fundFromBucketId"> {
  fundFromName: string | null;
}

const STARTER_GOALS: StarterGoal[] = [
  {
    name: "Emergency Fund",
    type: "emergency_fund",
    targetAmount: 72000,
    currentAmount: 24000,
    targetDate: "2027-12-01",
    priority: "high",
    apr: 0,
    minimumPayment: 0,
    fundFromName: "Emergency Savings",
  },
  {
    name: "Wedding Travel",
    type: "travel",
    targetAmount: 2000,
    currentAmount: 0,
    targetDate: "2026-09-01",
    priority: "medium",
    apr: 0,
    minimumPayment: 0,
    fundFromName: "Travel Savings",
  },
  {
    name: "Pay Off Credit Card",
    type: "debt_payoff",
    targetAmount: 0,
    currentAmount: 34000,
    targetDate: "",
    priority: "high",
    apr: 9,
    minimumPayment: 680,
    fundFromName: "Debt Payoff",
  },
];

export function buildInitialState(): SetupState {
  const buckets: Bucket[] = STARTER_BUCKETS.map((b) => ({
    ...b,
    id: nextId("bucket"),
  }));

  const goals: Goal[] = STARTER_GOALS.map((g) => {
    const { fundFromName, ...rest } = g;
    const match = fundFromName
      ? buckets.find((b) => b.name === fundFromName)
      : undefined;
    return {
      ...rest,
      id: nextId("goal"),
      fundFromBucketId: match ? match.id : null,
    };
  });

  return { buckets, goals, furthestStep: 0 };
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
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return "No target date";
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}
