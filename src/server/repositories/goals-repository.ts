import { resolveEffectiveTarget } from "@/domain/budgets/resolve-effective-target";
import {
  interpretStoredGoalAmounts,
  toStoredGoalAmounts,
} from "@/domain/goals/goal-amounts";
import { toDbCents } from "@/lib/money/serialize";
import type {
  BucketType,
  GoalAmounts,
  GoalRecord,
  GoalStatus,
  GoalType,
  SafeToSpendObligation,
} from "@/types/finance";
import type { AppSupabaseClient } from "@/server/supabase-client";

/** No such goal for this user in the state the operation needs. */
export class GoalNotFoundError extends Error {
  constructor() {
    super("Goal not found.");
    this.name = "GoalNotFoundError";
  }
}

/** The requested funding bucket already funds a different goal. */
export class FundingBucketTakenError extends Error {
  constructor() {
    super("That bucket already funds another goal.");
    this.name = "FundingBucketTakenError";
  }
}

const UNIQUE_VIOLATION = "23505";
const NO_DATA_FOUND = "P0002";

function goalWriteError(code: string | undefined, fallback: string): Error {
  if (code === UNIQUE_VIOLATION) return new FundingBucketTakenError();
  if (code === NO_DATA_FOUND) return new GoalNotFoundError();
  return new Error(fallback);
}

const GOAL_COLUMNS =
  "id, name, goal_type, target_cents, current_cents, status, priority, target_date, linked_debt_id";

/** A goal and the bucket that funds it, saved together. */
export interface GoalSave {
  /** Null creates a goal; an id edits that goal. */
  id: string | null;
  name: string;
  goalType: GoalType;
  amounts: GoalAmounts;
  /** YYYY-MM-DD, or null for no target date. */
  targetDate: string | null;
  priority: number;
  /** Null leaves the goal with no funding source. */
  fundingBucketId: string | null;
  /** A debt-payoff goal's own debt. Null for every other goal. */
  linkedDebtId: string | null;
}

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
  /** Every goal in every status, highest priority first. */
  listGoals(userId: string): Promise<GoalRecord[]>;
  /**
   * Creates or edits a goal and sets its funding bucket in one transaction.
   * Returns the goal id. The owner is the authenticated session.
   */
  saveGoal(input: GoalSave): Promise<string>;
  /**
   * Changes a goal's status and records an audit event in one transaction.
   * Completing or archiving releases the funding bucket and returns its id.
   */
  setGoalStatus(goalId: string, status: GoalStatus): Promise<string | null>;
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
  linked_debt_id: string | null;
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
    linkedDebtId: row.linked_debt_id,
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
      .select(GOAL_COLUMNS)
      .eq("user_id", userId)
      .eq("status", "active")
      .order("priority", { ascending: true });

    if (error) {
      throw new Error("Failed to load goals.");
    }

    return (data ?? []).map(toGoalRecord);
  }

  async listGoals(userId: string): Promise<GoalRecord[]> {
    const { data, error } = await this.client
      .from("goals")
      .select(GOAL_COLUMNS)
      .eq("user_id", userId)
      .order("priority", { ascending: true })
      .order("created_at", { ascending: true });

    if (error) {
      throw new Error("Failed to load goals.");
    }

    return (data ?? []).map(toGoalRecord);
  }

  async saveGoal(input: GoalSave): Promise<string> {
    const stored = toStoredGoalAmounts(input.amounts);
    const { data, error } = await this.client.rpc("save_goal", {
      p_name: input.name,
      p_goal_type: input.goalType,
      p_target_cents: toDbCents(stored.targetCents),
      p_current_cents: toDbCents(stored.currentCents),
      p_priority: input.priority,
      ...(input.targetDate === null ? {} : { p_target_date: input.targetDate }),
      ...(input.fundingBucketId === null
        ? {}
        : { p_funding_bucket_id: input.fundingBucketId }),
      ...(input.id === null ? {} : { p_goal_id: input.id }),
      ...(input.linkedDebtId === null
        ? {}
        : { p_linked_debt_id: input.linkedDebtId }),
    });

    if (error || !data) {
      throw goalWriteError(error?.code, "Failed to save goal.");
    }
    return data;
  }

  async setGoalStatus(
    goalId: string,
    status: GoalStatus,
  ): Promise<string | null> {
    const { data, error } = await this.client.rpc("set_goal_status", {
      p_goal_id: goalId,
      p_status: status,
    });

    if (error) {
      throw goalWriteError(error.code, "Failed to update goal.");
    }
    return data ?? null;
  }

  async getGoal(userId: string, goalId: string): Promise<GoalRecord | null> {
    const { data, error } = await this.client
      .from("goals")
      .select(GOAL_COLUMNS)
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
