import type { SafeToSpendObligation } from "@/types/finance";

export interface CommittedGoalContributionInput {
  /**
   * Full-period `budget_bucket_targets` amounts for buckets that fund a goal.
   * The bucket target is the source of a goal's recurring commitment
   * (rules.md Savings and goals #11), but it covers a whole budget period.
   */
  recurringFundingTargets: SafeToSpendObligation[];
  /**
   * Bucket-targeted paycheck allocations falling inside the horizon. These are
   * dated, so they are the precise commitment for this horizon.
   */
  scheduledBucketAllocations: SafeToSpendObligation[];
  /**
   * `allocation_type = 'goal'` allocations inside the horizon. One-off
   * contributions only — never the recurring cadence (rules.md Paychecks #5).
   */
  oneOffGoalAllocations: SafeToSpendObligation[];
}

/**
 * Resolves what bucket-funded goals have committed *inside a horizon*.
 *
 * A bucket's recurring target covers a whole budget period, which is normally
 * longer than the safe-to-spend horizon (rules.md Safe to spend #7). Reserving
 * the full period target against a to-next-paycheck horizon overstates what is
 * committed, so when the funding bucket has dated allocations inside the
 * horizon those are used instead and the period target is not reserved on top
 * of them — the same cadence must not be funded twice (rules.md Savings and
 * goals #11).
 *
 * When a funding bucket has no dated allocation in the horizon the user has
 * not scheduled it against a paycheck, so the period target is the only signal
 * available and is reserved in full — the conservative direction (rules.md
 * Safe to spend #5).
 */
export function resolveCommittedGoalContributions(
  input: CommittedGoalContributionInput,
): SafeToSpendObligation[] {
  const scheduledBucketIds = new Set(
    input.scheduledBucketAllocations
      .map((allocation) => allocation.sourceBucketId)
      .filter((bucketId): bucketId is string => Boolean(bucketId)),
  );

  const unscheduledRecurring = input.recurringFundingTargets.filter(
    (target) =>
      !target.sourceBucketId || !scheduledBucketIds.has(target.sourceBucketId),
  );

  return [...unscheduledRecurring, ...input.oneOffGoalAllocations];
}
