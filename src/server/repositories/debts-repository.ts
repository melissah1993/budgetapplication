import type {
  AprRatePoint,
  MoneyCents,
  SafeToSpendObligation,
} from "@/types/finance";
import type { AppSupabaseClient } from "@/server/supabase-client";

export interface DebtRecord {
  id: string;
  name: string;
  balanceCents: MoneyCents;
  aprBasisPoints: number;
}

export interface DebtsRepository {
  listMinimumPaymentsDue(userId: string): Promise<SafeToSpendObligation[]>;
  listDebtsByIds(userId: string, debtIds: string[]): Promise<DebtRecord[]>;
  listRateHistoryForDebts(
    userId: string,
    debtIds: string[],
  ): Promise<Map<string, AprRatePoint[]>>;
  /**
   * Updates APR and inserts debt_rate_history in the same database
   * transaction via apply_debt_apr_change. No-ops when the rate is unchanged.
   */
  applyAprChange(
    userId: string,
    debtId: string,
    aprBasisPoints: number,
    effectiveAt: string,
  ): Promise<{ historyId: string | null }>;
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

  async listDebtsByIds(
    userId: string,
    debtIds: string[],
  ): Promise<DebtRecord[]> {
    if (debtIds.length === 0) return [];

    const { data, error } = await this.client
      .from("debts")
      .select("id, name, balance_cents, apr_basis_points")
      .eq("user_id", userId)
      .in("id", debtIds);

    if (error) {
      throw new Error("Failed to load debts.");
    }

    return (data ?? []).map((debt) => ({
      id: debt.id,
      name: debt.name,
      balanceCents: BigInt(debt.balance_cents),
      aprBasisPoints: debt.apr_basis_points,
    }));
  }

  async listRateHistoryForDebts(
    userId: string,
    debtIds: string[],
  ): Promise<Map<string, AprRatePoint[]>> {
    const historyByDebt = new Map<string, AprRatePoint[]>();
    if (debtIds.length === 0) return historyByDebt;

    const { data, error } = await this.client
      .from("debt_rate_history")
      .select("debt_id, apr_basis_points, effective_at")
      .eq("user_id", userId)
      .in("debt_id", debtIds)
      .order("effective_at", { ascending: true });

    if (error) {
      throw new Error("Failed to load debt rate history.");
    }

    for (const row of data ?? []) {
      const points = historyByDebt.get(row.debt_id) ?? [];
      points.push({
        aprBasisPoints: row.apr_basis_points,
        effectiveAt: row.effective_at,
      });
      historyByDebt.set(row.debt_id, points);
    }

    return historyByDebt;
  }

  async applyAprChange(
    userId: string,
    debtId: string,
    aprBasisPoints: number,
    effectiveAt: string,
  ): Promise<{ historyId: string | null }> {
    const { data: owned, error: ownedError } = await this.client
      .from("debts")
      .select("id")
      .eq("user_id", userId)
      .eq("id", debtId)
      .maybeSingle();

    if (ownedError) {
      throw new Error("Failed to load debt.");
    }
    if (!owned) {
      throw new Error("Debt not found.");
    }

    const { data, error } = await this.client.rpc("apply_debt_apr_change", {
      p_debt_id: debtId,
      p_apr_basis_points: aprBasisPoints,
      p_effective_at: effectiveAt,
    });

    if (error) {
      throw new Error("Failed to update debt APR.");
    }

    return { historyId: data };
  }
}
