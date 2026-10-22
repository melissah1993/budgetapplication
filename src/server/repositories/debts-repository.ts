import type { SafeToSpendObligation } from "@/types/finance";
import type { AppSupabaseClient } from "@/server/supabase-client";

export interface DebtsRepository {
  listMinimumPaymentsDue(userId: string): Promise<SafeToSpendObligation[]>;
  /** Accounts with an active debt whose minimum payment is reserved. */
  listAccountsWithReservedPayment(userId: string): Promise<Set<string>>;
}
export class SupabaseDebtsRepository implements DebtsRepository {
  constructor(private readonly client: AppSupabaseClient) {}

  async listMinimumPaymentsDue(
    userId: string,
  ): Promise<SafeToSpendObligation[]> {
    const { data, error } = await this.client
      .from("debts")
      .select("id, name, minimum_payment_cents, is_active")
      .eq("user_id", userId)
      .eq("is_active", true);

    if (error) {
      throw new Error("Failed to load debts.");
    }

    return (data ?? []).map((debt) => ({
      id: debt.id,
      label: `${debt.name} minimum payment`,
      amountCents: BigInt(debt.minimum_payment_cents),
    }));
  }

  async listAccountsWithReservedPayment(userId: string): Promise<Set<string>> {
    const { data, error } = await this.client
      .from("debts")
      .select("account_id")
      .eq("user_id", userId)
      .eq("is_active", true)
      .gt("minimum_payment_cents", 0)
      .not("account_id", "is", null);

    if (error) {
      throw new Error("Failed to load debts.");
    }

    return new Set(
      (data ?? []).flatMap((debt) =>
        debt.account_id ? [debt.account_id] : [],
      ),
    );
  }
}
