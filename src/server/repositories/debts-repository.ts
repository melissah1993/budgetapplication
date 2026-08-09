import type { SafeToSpendObligation } from "@/types/finance";
import type { AppSupabaseClient } from "@/server/supabase-client";

export interface DebtsRepository {
  listMinimumPaymentsDue(userId: string): Promise<SafeToSpendObligation[]>;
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
}
