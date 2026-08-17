import type {
  BucketType,
  GoalType,
  MoneyCents,
  SafeToSpendObligation,
} from "@/types/finance";
import type { AppSupabaseClient } from "@/server/supabase-client";

export interface GoalRecord {
  id: string;
  name: string;
  goalType: GoalType;
  targetCents: MoneyCents;
  currentCents: MoneyCents;
  status: "active" | "paused" | "completed" | "cancelled";
  priority: number;
  targetDate: string | null;
  linkedDebtId: string | null;
}

export interface FundingBucketRecord {
  id: string;
  name: string;
  bucketType: BucketType;
  fundedGoalId: string;
}

export interface RealizedAllocationRecord {
  id: string;
  bucketId: string;
  amountCents: MoneyCents;
  paycheckExpectedOn: string | null;
}

export interface GoalContributionInsert {
  userId: string;
  goalId: string;
  amountCents: MoneyCents;
  contributedOn: string;
  sourceAllocationId: string;
}

export interface GoalsRepository {
  listActiveGoals(userId: string): Promise<GoalRecord[]>;
  listCommittedContributions(userId: string): Promise<SafeToSpendObligation[]>;
  getGoalById(userId: string, goalId: string): Promise<GoalRecord | null>;
  listFundingBucketsForGoals(
    userId: string,
    goalIds: string[],
  ): Promise<FundingBucketRecord[]>;
  listRealizedAllocationsForBuckets(
    userId: string,
    bucketIds: string[],
  ): Promise<RealizedAllocationRecord[]>;
  findContributionBySourceAllocationId(
    userId: string,
    allocationId: string,
  ): Promise<{ id: string } | null>;
  insertGoalContribution(
    input: GoalContributionInsert,
  ): Promise<{ id: string; inserted: boolean }>;
  incrementGoalCurrentCents(
    userId: string,
    goalId: string,
    amountCents: MoneyCents,
  ): Promise<void>;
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
    targetCents: BigInt(row.target_cents),
    currentCents: BigInt(row.current_cents),
    status: row.status,
    priority: row.priority,
    targetDate: row.target_date,
    linkedDebtId: row.linked_debt_id,
  };
}

export class SupabaseGoalsRepository implements GoalsRepository {
  constructor(private readonly client: AppSupabaseClient) {}

  async listActiveGoals(userId: string): Promise<GoalRecord[]> {
    const { data, error } = await this.client
      .from("goals")
      .select(
        "id, name, goal_type, target_cents, current_cents, status, priority, target_date, linked_debt_id",
      )
      .eq("user_id", userId)
      .eq("status", "active")
      .order("priority", { ascending: true });

    if (error) {
      throw new Error("Failed to load goals.");
    }

    return (data ?? []).map(toGoalRecord);
  }

  async getGoalById(
    userId: string,
    goalId: string,
  ): Promise<GoalRecord | null> {
    const { data, error } = await this.client
      .from("goals")
      .select(
        "id, name, goal_type, target_cents, current_cents, status, priority, target_date, linked_debt_id",
      )
      .eq("user_id", userId)
      .eq("id", goalId)
      .maybeSingle();

    if (error) {
      throw new Error("Failed to load goal.");
    }
    return data ? toGoalRecord(data) : null;
  }

  async listCommittedContributions(
    userId: string,
  ): Promise<SafeToSpendObligation[]> {
    const { data, error } = await this.client
      .from("paycheck_allocations")
      .select("id, label, amount_cents, allocation_type, status")
      .eq("user_id", userId)
      .eq("allocation_type", "goal")
      .in("status", ["planned", "reserved", "transferred"]);

    if (error) {
      throw new Error("Failed to load committed goal contributions.");
    }

    return (data ?? []).map((row) => ({
      id: row.id,
      label: row.label,
      amountCents: BigInt(row.amount_cents),
    }));
  }

  async listFundingBucketsForGoals(
    userId: string,
    goalIds: string[],
  ): Promise<FundingBucketRecord[]> {
    if (goalIds.length === 0) return [];

    const { data, error } = await this.client
      .from("budget_buckets")
      .select("id, name, bucket_type, funded_goal_id")
      .eq("user_id", userId)
      .in("funded_goal_id", goalIds);

    if (error) {
      throw new Error("Failed to load funding buckets.");
    }

    return (data ?? []).flatMap((row) => {
      if (!row.funded_goal_id) return [];
      return [
        {
          id: row.id,
          name: row.name,
          bucketType: row.bucket_type,
          fundedGoalId: row.funded_goal_id,
        },
      ];
    });
  }

  async listRealizedAllocationsForBuckets(
    userId: string,
    bucketIds: string[],
  ): Promise<RealizedAllocationRecord[]> {
    if (bucketIds.length === 0) return [];

    const { data, error } = await this.client
      .from("paycheck_allocations")
      .select("id, bucket_id, amount_cents, status, paycheck_id")
      .eq("user_id", userId)
      .in("bucket_id", bucketIds)
      .in("status", ["reserved", "transferred", "paid", "reconciled"]);

    if (error) {
      throw new Error("Failed to load realized allocations.");
    }

    const rows = (data ?? []).filter((row) => row.bucket_id);
    const paycheckIds = [
      ...new Set(rows.map((row) => row.paycheck_id).filter(Boolean)),
    ];
    const expectedOnByPaycheck = new Map<string, string>();

    if (paycheckIds.length > 0) {
      const { data: paychecks, error: paycheckError } = await this.client
        .from("paychecks")
        .select("id, expected_on")
        .eq("user_id", userId)
        .in("id", paycheckIds);

      if (paycheckError) {
        throw new Error("Failed to load paycheck dates for allocations.");
      }
      for (const paycheck of paychecks ?? []) {
        expectedOnByPaycheck.set(paycheck.id, paycheck.expected_on);
      }
    }

    return rows.map((row) => ({
      id: row.id,
      bucketId: row.bucket_id as string,
      amountCents: BigInt(row.amount_cents),
      paycheckExpectedOn: expectedOnByPaycheck.get(row.paycheck_id) ?? null,
    }));
  }

  async findContributionBySourceAllocationId(
    userId: string,
    allocationId: string,
  ): Promise<{ id: string } | null> {
    const { data, error } = await this.client
      .from("goal_contributions")
      .select("id")
      .eq("user_id", userId)
      .eq("source_allocation_id", allocationId)
      .maybeSingle();

    if (error) {
      throw new Error("Failed to load goal contribution.");
    }
    return data ? { id: data.id } : null;
  }

  async insertGoalContribution(
    input: GoalContributionInsert,
  ): Promise<{ id: string; inserted: boolean }> {
    const existing = await this.findContributionBySourceAllocationId(
      input.userId,
      input.sourceAllocationId,
    );
    if (existing) {
      return { id: existing.id, inserted: false };
    }

    const { data, error } = await this.client
      .from("goal_contributions")
      .insert({
        user_id: input.userId,
        goal_id: input.goalId,
        amount_cents: Number(input.amountCents),
        contributed_on: input.contributedOn,
        source_allocation_id: input.sourceAllocationId,
      })
      .select("id")
      .single();

    if (error) {
      if (error.code === "23505") {
        const raced = await this.findContributionBySourceAllocationId(
          input.userId,
          input.sourceAllocationId,
        );
        if (raced) return { id: raced.id, inserted: false };
      }
      throw new Error("Failed to record goal contribution.");
    }

    return { id: data.id, inserted: true };
  }

  async incrementGoalCurrentCents(
    userId: string,
    goalId: string,
    amountCents: MoneyCents,
  ): Promise<void> {
    const goal = await this.getGoalById(userId, goalId);
    if (!goal) {
      throw new Error("Failed to load goal.");
    }

    const { error } = await this.client
      .from("goals")
      .update({ current_cents: Number(goal.currentCents + amountCents) })
      .eq("user_id", userId)
      .eq("id", goalId);

    if (error) {
      throw new Error("Failed to update goal progress.");
    }
  }
}
