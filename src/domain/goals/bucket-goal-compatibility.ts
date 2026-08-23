import type { BucketType, GoalType } from "@/types/finance";

/** Savings-purpose goals that may be funded by `savings` or `goal` buckets. */
export const SAVINGS_PURPOSE_GOAL_TYPES = [
  "emergency_fund",
  "sinking_fund",
  "future_purchase",
  "travel",
  "home_maintenance",
  "investment",
  "retirement",
  "custom",
] as const satisfies readonly GoalType[];

/** Debt-purpose goals that may be funded by a `debt` bucket. */
export const DEBT_PURPOSE_GOAL_TYPES = [
  "debt_payoff",
  "promo_payoff",
] as const satisfies readonly GoalType[];

export const FUNDING_BUCKET_TYPES = ["savings", "goal", "debt"] as const;

export type SavingsPurposeGoalType =
  (typeof SAVINGS_PURPOSE_GOAL_TYPES)[number];
export type DebtPurposeGoalType = (typeof DEBT_PURPOSE_GOAL_TYPES)[number];

const SAVINGS_PURPOSE = new Set<string>(SAVINGS_PURPOSE_GOAL_TYPES);
const DEBT_PURPOSE = new Set<string>(DEBT_PURPOSE_GOAL_TYPES);

export function isSavingsPurposeGoalType(
  goalType: string,
): goalType is SavingsPurposeGoalType {
  return SAVINGS_PURPOSE.has(goalType);
}

export function isDebtPurposeGoalType(
  goalType: string,
): goalType is DebtPurposeGoalType {
  return DEBT_PURPOSE.has(goalType);
}

export function isFundingBucketType(
  bucketType: string,
): bucketType is (typeof FUNDING_BUCKET_TYPES)[number] {
  return (
    bucketType === "savings" || bucketType === "goal" || bucketType === "debt"
  );
}

/**
 * Compatibility for `budget_buckets.funded_goal_id` (rules.md Savings #10,
 * data-model.md Bucket-goal funding).
 *
 * - `savings` / `goal` buckets → savings-purpose goals only
 * - `debt` buckets → `debt_payoff` / `promo_payoff` only
 * - `essential` / `discretionary` buckets never fund a goal
 */
export function bucketMayFundGoal(
  bucketType: BucketType,
  goalType: GoalType,
): boolean {
  return bucketGoalCompatibilityError(bucketType, goalType) === null;
}

export function bucketGoalCompatibilityError(
  bucketType: BucketType,
  goalType: GoalType,
): string | null {
  if (bucketType === "essential" || bucketType === "discretionary") {
    return "Essential and discretionary buckets cannot fund a goal.";
  }

  if (bucketType === "savings" || bucketType === "goal") {
    if (isSavingsPurposeGoalType(goalType)) return null;
    return "Savings and goal buckets may only fund savings-purpose goals.";
  }

  if (bucketType === "debt") {
    if (isDebtPurposeGoalType(goalType)) return null;
    return "Debt buckets may only fund debt-payoff or promo-payoff goals.";
  }

  return "This bucket type cannot fund a goal.";
}
