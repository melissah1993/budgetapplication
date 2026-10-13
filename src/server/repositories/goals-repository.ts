import { resolveEffectiveTarget } from "@/domain/budgets/resolve-effective-target";
import { interpretStoredGoalAmounts } from "@/domain/goals/goal-amounts";
import type {
  BucketType,
  GoalRecord,
  GoalType,
  SafeToSpendObligation,
} from "@/types/finance";
import type { AppSupabaseClient } from "@/server/supabase-client";

export interface GoalFundingTarget {
  bucketId: string;
  bucketName: string;
  bucketType: BucketType;
  fundedGoalId: string;
  targetId: string;
  plannedCents: bigint;
}

export interface GoalsRepository {
  listActiveGoals(userId: string): Promise<GoalRecord[]>;
  getGoal(userId: string, goalId: string): Promise<GoalRecord | null>;
  listFundingTargetsForActivePeriod(
    userId: string,
    asOfDate: string,
  ): Promise<GoalFundingTarget[]>;
  listRecurringFundingCommitments(
    userId: string,
    asOfDate: string,
  ): Promise<SafeToSpendObligation[]>;
}

function toGoalRecord(row: {
  id: string;
  name: string;
  goal_type: GoalType;
  target_cents: number;
  current_cents: number;
  status: GoalRecord["status"];
  priority: number;
  target_date: string | null;
}): GoalRecord {
  return {
    id: row.id,
    name: row.name,
    goalType: row.goal_type,
    amounts: interpretStoredGoalAmounts(row.goal_type, {
      targetCents: BigInt(row.target_cents),
      currentCents: BigInt(row.current_cents),
    }),
    status: row.status,
    priority: row.priority,
    targetDate: row.target_date,
  };
}

export class SupabaseGoalsRepository implements GoalsRepository {
  /**
   * Funding targets are read by both the safe-to-spend and goals paths, which
   * a dashboard render runs concurrently. Caching the in-flight promise
   * collapses those into one query chain when the same instance is shared.
   *
   * Request-scoped: construct one per request (as the route handlers do) —
   * a longer-lived instance would serve stale targets.
   */
  private readonly fundingTargets = new Map<
    string,
    Promise<GoalFundingTarget[]>
  >();

  constructor(private readonly client: AppSupabaseClient) {}

  async listActiveGoals(userId: string): Promise<GoalRecord[]> {
    const { data, error } = await this.client
      .from("goals")
      .select(
        "id, name, goal_type, target_cents, current_cents, status, priority, target_date",
      )
      .eq("user_id", userId)
      .eq("status", "active")
      .order("priority", { ascending: true });

    if (error) {
      throw new Error("Failed to load goals.");
    }

    return (data ?? []).map(toGoalRecord);
  }

  async getGoal(userId: string, goalId: string): Promise<GoalRecord | null> {
    const { data, error } = await this.client
      .from("goals")
      .select(
        "id, name, goal_type, target_cents, current_cents, status, priority, target_date",
      )
      .eq("user_id", userId)
      .eq("id", goalId)
      .maybeSingle();

    if (error) {
      throw new Error("Failed to load goal.");
    }
    if (!data) return null;
    return toGoalRecord(data);
  }

  listFundingTargetsForActivePeriod(
    userId: string,
    asOfDate: string,
  ): Promise<GoalFundingTarget[]> {
    const key = `${userId}:${asOfDate}`;
    const inFlight = this.fundingTargets.get(key);
    if (inFlight) return inFlight;

    const pending = this.fetchFundingTargetsForActivePeriod(userId, asOfDate);
    this.fundingTargets.set(key, pending);
    // Don't cache a failure — a retry within the same request should re-query.
    pending.catch(() => this.fundingTargets.delete(key));
    return pending;
  }

  private async fetchFundingTargetsForActivePeriod(
    userId: string,
    asOfDate: string,
  ): Promise<GoalFundingTarget[]> {
    const { data: buckets, error: bucketError } = await this.client
      .from("budget_buckets")
      .select(
        "id, name, bucket_type, funded_goal_id, default_monthly_target_cents, default_cap_type",
      )
      .eq("user_id", userId)
      .eq("is_active", true)
      .is("archived_at", null)
      .not("funded_goal_id", "is", null);

    if (bucketError) {
      throw new Error("Failed to load funding buckets.");
    }

    const fundingBuckets = (buckets ?? []).filter(
      (bucket): bucket is typeof bucket & { funded_goal_id: string } =>
        Boolean(bucket.funded_goal_id),
    );
    if (fundingBuckets.length === 0) return [];

    const periodId = await this.findActiveMonthlyPeriodId(userId, asOfDate);
    const targetByBucket = new Map<
      string,
      { id: string; plannedCents: bigint; capType: "none" | "soft" | "hard" }
    >();

    if (periodId) {
      const bucketIds = fundingBuckets.map((bucket) => bucket.id);
      const { data: targets, error: targetError } = await this.client
        .from("budget_bucket_targets")
        .select("id, bucket_id, planned_cents, cap_type")
        .eq("user_id", userId)
        .eq("period_id", periodId)
        .in("bucket_id", bucketIds);

      if (targetError) {
        throw new Error("Failed to load funding bucket targets.");
      }

      for (const target of targets ?? []) {
        targetByBucket.set(target.bucket_id, {
          id: target.id,
          plannedCents: BigInt(target.planned_cents),
          capType: target.cap_type,
        });
      }
    }

    return fundingBuckets.map((bucket) => {
      const periodTarget = targetByBucket.get(bucket.id) ?? null;
      const effective = resolveEffectiveTarget(
        periodTarget
          ? {
              plannedCents: periodTarget.plannedCents,
              capType: periodTarget.capType,
            }
          : null,
        {
          defaultMonthlyTargetCents: BigInt(
            bucket.default_monthly_target_cents,
          ),
          defaultCapType: bucket.default_cap_type,
        },
      );
      return {
        bucketId: bucket.id,
        bucketName: bucket.name,
        bucketType: bucket.bucket_type,
        fundedGoalId: bucket.funded_goal_id,
        targetId: periodTarget?.id ?? bucket.id,
        plannedCents: effective.plannedCents,
      };
    });
  }

  /**
   * Recurring commitment for a bucket-funded goal, sourced from the funding
   * bucket's active `budget_bucket_targets` row (rules.md Savings and goals
   * #11). These amounts cover the whole budget period; scoping them to a
   * safe-to-spend horizon is `resolveCommittedGoalContributions`' job.
   *
   * One-off `allocation_type = 'goal'` contributions are deliberately not read
   * here — `PaychecksRepository.listCommittedAllocationsInHorizon` already
   * returns them scoped to the horizon, and reading them again unscoped would
   * reserve contributions dated well beyond it.
   */
  async listRecurringFundingCommitments(
    userId: string,
    asOfDate: string,
  ): Promise<SafeToSpendObligation[]> {
    const fundingTargets = await this.listFundingTargetsForActivePeriod(
      userId,
      asOfDate,
    );
    if (fundingTargets.length === 0) return [];

    const goalIds = [
      ...new Set(fundingTargets.map((target) => target.fundedGoalId)),
    ];
    const { data: goals, error: goalError } = await this.client
      .from("goals")
      .select("id, name")
      .eq("user_id", userId)
      .in("id", goalIds);

    if (goalError) {
      throw new Error("Failed to load funded goals.");
    }

    const goalNameById = new Map(
      (goals ?? []).map((goal) => [goal.id, goal.name]),
    );

    return fundingTargets.map((target) => ({
      id: target.targetId,
      label: `${target.bucketName} → ${goalNameById.get(target.fundedGoalId) ?? "Goal"}`,
      amountCents: target.plannedCents,
      sourceBucketId: target.bucketId,
    }));
  }

  private async findActiveMonthlyPeriodId(
    userId: string,
    asOfDate: string,
  ): Promise<string | null> {
    const { data, error } = await this.client
      .from("budget_periods")
      .select("id")
      .eq("user_id", userId)
      .eq("period_type", "monthly")
      .lte("starts_on", asOfDate)
      .gte("ends_on", asOfDate)
      .maybeSingle();

    if (error) {
      throw new Error("Failed to load budget period.");
    }
    return data?.id ?? null;
  }
}
