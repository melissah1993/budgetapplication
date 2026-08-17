import type {
  BudgetBucketTargetInput,
  BudgetSpendEntry,
} from "@/types/finance";
import type { AppSupabaseClient } from "@/server/supabase-client";

export interface BudgetPeriodRecord {
  id: string;
  startsOn: string;
  endsOn: string;
}

export interface BudgetBucketRecord {
  id: string;
  name: string;
  bucketType: BudgetBucketTargetInput["bucketType"];
  fundedGoalId: string | null;
}

export interface BudgetsRepository {
  getCurrentMonthlyPeriod(
    userId: string,
    asOfDate: string,
  ): Promise<BudgetPeriodRecord | null>;
  listTargetsForPeriod(
    userId: string,
    periodId: string,
  ): Promise<BudgetBucketTargetInput[]>;
  listSpendEntriesForPeriod(
    userId: string,
    startsOn: string,
    endsOn: string,
  ): Promise<BudgetSpendEntry[]>;
  getBucketById(
    userId: string,
    bucketId: string,
  ): Promise<BudgetBucketRecord | null>;
  setBucketFundedGoalId(
    userId: string,
    bucketId: string,
    goalId: string | null,
  ): Promise<void>;
}

export class SupabaseBudgetsRepository implements BudgetsRepository {
  constructor(private readonly client: AppSupabaseClient) {}

  async getCurrentMonthlyPeriod(
    userId: string,
    asOfDate: string,
  ): Promise<BudgetPeriodRecord | null> {
    const { data, error } = await this.client
      .from("budget_periods")
      .select("id, starts_on, ends_on")
      .eq("user_id", userId)
      .eq("period_type", "monthly")
      .lte("starts_on", asOfDate)
      .gte("ends_on", asOfDate)
      .maybeSingle();

    if (error) {
      throw new Error("Failed to load budget period.");
    }
    if (!data) return null;

    return {
      id: data.id,
      startsOn: data.starts_on,
      endsOn: data.ends_on,
    };
  }

  async listTargetsForPeriod(
    userId: string,
    periodId: string,
  ): Promise<BudgetBucketTargetInput[]> {
    const { data: targets, error } = await this.client
      .from("budget_bucket_targets")
      .select("bucket_id, planned_cents")
      .eq("user_id", userId)
      .eq("period_id", periodId);

    if (error) {
      throw new Error("Failed to load budget targets.");
    }

    const bucketIds = (targets ?? []).map((row) => row.bucket_id);
    if (bucketIds.length === 0) return [];

    const { data: buckets, error: bucketError } = await this.client
      .from("budget_buckets")
      .select("id, name, bucket_type")
      .eq("user_id", userId)
      .in("id", bucketIds);

    if (bucketError) {
      throw new Error("Failed to load budget buckets.");
    }

    const bucketById = new Map(
      (buckets ?? []).map((bucket) => [bucket.id, bucket]),
    );

    return (targets ?? []).flatMap((row) => {
      const bucket = bucketById.get(row.bucket_id);
      if (!bucket) return [];
      return [
        {
          bucketId: row.bucket_id,
          name: bucket.name,
          bucketType: bucket.bucket_type,
          plannedCents: BigInt(row.planned_cents),
        },
      ];
    });
  }

  async listSpendEntriesForPeriod(
    userId: string,
    startsOn: string,
    endsOn: string,
  ): Promise<BudgetSpendEntry[]> {
    const { data, error } = await this.client
      .from("transactions")
      .select(
        "bucket_id, amount_cents, transaction_type, status, is_excluded_from_spending, occurred_at",
      )
      .eq("user_id", userId)
      .gte("occurred_at", `${startsOn}T00:00:00.000Z`)
      .lte("occurred_at", `${endsOn}T23:59:59.999Z`);

    if (error) {
      throw new Error("Failed to load period transactions.");
    }

    return (data ?? [])
      .filter((row) => row.bucket_id)
      .map((row) => ({
        bucketId: row.bucket_id as string,
        amountCents: BigInt(row.amount_cents),
        transactionType: row.transaction_type,
        status: row.status,
        isExcludedFromSpending: row.is_excluded_from_spending,
      }));
  }

  async getBucketById(
    userId: string,
    bucketId: string,
  ): Promise<BudgetBucketRecord | null> {
    const { data, error } = await this.client
      .from("budget_buckets")
      .select("id, name, bucket_type, funded_goal_id")
      .eq("user_id", userId)
      .eq("id", bucketId)
      .maybeSingle();

    if (error) {
      throw new Error("Failed to load budget bucket.");
    }
    if (!data) return null;

    return {
      id: data.id,
      name: data.name,
      bucketType: data.bucket_type,
      fundedGoalId: data.funded_goal_id,
    };
  }

  async setBucketFundedGoalId(
    userId: string,
    bucketId: string,
    goalId: string | null,
  ): Promise<void> {
    const { error } = await this.client
      .from("budget_buckets")
      .update({ funded_goal_id: goalId })
      .eq("user_id", userId)
      .eq("id", bucketId);

    if (error) {
      throw new Error("Failed to update bucket funding link.");
    }
  }
}
