import type { SafeToSpendObligation } from "@/types/finance";
import type { AppSupabaseClient } from "@/server/supabase-client";

export interface BillsRepository {
  /** Active recurring bills on file, committed or not. */
  countActiveBills(userId: string): Promise<number>;
  listCommittedDueBefore(
    userId: string,
    horizonEndDate: string,
  ): Promise<SafeToSpendObligation[]>;
}

export class SupabaseBillsRepository implements BillsRepository {
  constructor(private readonly client: AppSupabaseClient) {}

  async countActiveBills(userId: string): Promise<number> {
    const { count, error } = await this.client
      .from("recurring_bills")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .eq("is_active", true);

    if (error) {
      throw new Error("Failed to count recurring bills.");
    }

    return count ?? 0;
  }

  async listCommittedDueBefore(
    userId: string,
    horizonEndDate: string,
  ): Promise<SafeToSpendObligation[]> {
    const { data, error } = await this.client
      .from("recurring_bills")
      .select(
        "id, name, amount_cents, estimated_cents, due_day_of_month, is_committed, is_active",
      )
      .eq("user_id", userId)
      .eq("is_active", true)
      .eq("is_committed", true);

    if (error) {
      throw new Error("Failed to load recurring bills.");
    }

    const horizon = new Date(`${horizonEndDate}T00:00:00.000Z`);
    const horizonYear = horizon.getUTCFullYear();
    const horizonMonth = horizon.getUTCMonth();
    const obligations: SafeToSpendObligation[] = [];

    for (const bill of data ?? []) {
      const dueDay = bill.due_day_of_month ?? 1;
      const dueDate = new Date(Date.UTC(horizonYear, horizonMonth, dueDay));
      if (dueDate > horizon) continue;
      obligations.push({
        id: bill.id,
        label: bill.name,
        amountCents: BigInt(bill.estimated_cents ?? bill.amount_cents),
        dueDate: dueDate.toISOString().slice(0, 10),
      });
    }

    return obligations;
  }
}
