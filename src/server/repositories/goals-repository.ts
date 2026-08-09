import type { GoalSummary, SafeToSpendObligation } from "@/types/finance";
import type { AppSupabaseClient } from "@/server/supabase-client";

export interface GoalsRepository {
  listActiveGoals(userId: string): Promise<GoalSummary[]>;
  listCommittedContributions(
    userId: string,
  ): Promise<SafeToSpendObligation[]>;
}

export class SupabaseGoalsRepository implements GoalsRepository {
  constructor(private readonly client: AppSupabaseClient) {}

  async listActiveGoals(userId: string): Promise<GoalSummary[]> {
    const { data, error } = await this.client
      .from("goals")
      .select(
        "id, name, target_cents, current_cents, status, priority, target_date",
      )
      .eq("user_id", userId)
      .eq("status", "active")
      .order("priority", { ascending: true });

    if (error) {
      throw new Error("Failed to load goals.");
    }

    return (data ?? []).map((goal) => ({
      id: goal.id,
      name: goal.name,
      targetCents: BigInt(goal.target_cents),
      currentCents: BigInt(goal.current_cents),
      status: goal.status,
      priority: goal.priority,
      targetDate: goal.target_date,
    }));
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
}
