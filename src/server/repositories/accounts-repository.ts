import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import type { AccountBalance } from "@/types/finance";

/**
 * Persistence boundary for financial accounts. Domain logic and components
 * must never query Supabase directly (docs/architecture.md) — they depend on
 * this interface instead, so the data source can be swapped or faked in tests.
 */
export interface AccountsRepository {
  listSpendableBalances(userId: string): Promise<AccountBalance[]>;
}

export class SupabaseAccountsRepository implements AccountsRepository {
  constructor(private readonly client: SupabaseClient<Database>) {}

  async listSpendableBalances(userId: string): Promise<AccountBalance[]> {
    const { data, error } = await this.client
      .from("financial_accounts")
      .select("id, account_type, current_balance_cents, is_emergency_savings")
      .eq("user_id", userId)
      .eq("is_active", true);

    if (error) {
      throw new Error("Failed to load financial accounts.");
    }

    // Supabase generates `bigint` columns as `number`; convert at this
    // boundary so bigint never leaks out of the persistence layer un-mapped
    // and domain code never has to think about the DB's numeric type.
    return (data ?? []).map((row) => ({
      accountId: row.id,
      balanceCents: BigInt(row.current_balance_cents),
      isEmergencySavings: row.is_emergency_savings,
      accountType: row.account_type,
    }));
  }
}
