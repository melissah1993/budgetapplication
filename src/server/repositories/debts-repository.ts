import { DEBT_TYPES, type AprRate, type DebtType } from "@/domain/debt/record";
import type { SafeToSpendObligation } from "@/types/finance";
import type { AppSupabaseClient } from "@/server/supabase-client";

export class DebtNotFoundError extends Error {
  constructor() {
    super("Debt not found.");
    this.name = "DebtNotFoundError";
  }
}

export interface DebtRecord {
  id: string;
  name: string;
  debtType: DebtType;
  balanceCents: bigint;
  minimumPaymentCents: bigint;
  /**
   * The rate column: the rate in force when the debt was last saved. Read
   * the current rate with `aprInForce`, never from this field.
   */
  storedAprBasisPoints: number;
  isActive: boolean;
  paidOn: string | null;
  accountId: string | null;
  rates: AprRate[];
}

export interface DebtWrite {
  id: string | null;
  name: string;
  debtType: DebtType;
  balanceCents: bigint;
  minimumPaymentCents: bigint;
  /** Rate in force today, written to the debt row. */
  aprBasisPoints: number;
  /** The rate being recorded, which may be a future or past date. */
  recordedAprBasisPoints: number;
  effectiveOn: string;
  accountId: string | null;
  paidOn: string | null;
}

export interface DebtsRepository {
  listMinimumPaymentsDue(userId: string): Promise<SafeToSpendObligation[]>;
  /** Accounts with an active debt whose minimum payment is reserved. */
  listAccountsWithReservedPayment(userId: string): Promise<Set<string>>;
  listDebts(userId: string): Promise<DebtRecord[]>;
  saveDebt(userId: string, input: DebtWrite): Promise<string>;
  setDebtActive(userId: string, debtId: string, active: boolean): Promise<void>;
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

  async listDebts(userId: string): Promise<DebtRecord[]> {
    const [debts, rates] = await Promise.all([
      this.client
        .from("debts")
        .select(
          "id, name, debt_type, balance_cents, apr_basis_points, minimum_payment_cents, is_active, paid_on, account_id",
        )
        .eq("user_id", userId)
        .order("name", { ascending: true }),
      this.client
        .from("debt_rate_history")
        .select("debt_id, effective_on, apr_basis_points")
        .eq("user_id", userId),
    ]);

    if (debts.error || rates.error) {
      throw new Error("Failed to load debts.");
    }

    const ratesByDebt = new Map<string, AprRate[]>();
    for (const rate of rates.data ?? []) {
      const list = ratesByDebt.get(rate.debt_id) ?? [];
      list.push({
        effectiveOn: rate.effective_on,
        aprBasisPoints: rate.apr_basis_points,
      });
      ratesByDebt.set(rate.debt_id, list);
    }

    return (debts.data ?? []).map((debt) => ({
      id: debt.id,
      name: debt.name,
      debtType: debtTypeOf(debt.debt_type),
      balanceCents: BigInt(debt.balance_cents),
      minimumPaymentCents: BigInt(debt.minimum_payment_cents),
      storedAprBasisPoints: debt.apr_basis_points,
      isActive: debt.is_active,
      paidOn: debt.paid_on,
      accountId: debt.account_id,
      rates: ratesByDebt.get(debt.id) ?? [],
    }));
  }

  async saveDebt(userId: string, input: DebtWrite): Promise<string> {
    const values = {
      name: input.name,
      debt_type: input.debtType,
      balance_cents: Number(input.balanceCents),
      minimum_payment_cents: Number(input.minimumPaymentCents),
      apr_basis_points: input.aprBasisPoints,
      account_id: input.accountId,
      paid_on: input.paidOn,
    };

    let debtId = input.id;
    let created = false;
    if (debtId === null) {
      const { data, error } = await this.client
        .from("debts")
        .insert({ ...values, user_id: userId })
        .select("id")
        .single();
      if (error || !data) throw new Error("Failed to save the debt.");
      debtId = data.id;
      created = true;
    } else {
      const { data, error } = await this.client
        .from("debts")
        .update(values)
        .eq("user_id", userId)
        .eq("id", debtId)
        .select("id")
        .maybeSingle();
      if (error) throw new Error("Failed to save the debt.");
      if (!data) throw new DebtNotFoundError();
    }

    const { error: rateError } = await this.client
      .from("debt_rate_history")
      .upsert(
        {
          user_id: userId,
          debt_id: debtId,
          effective_on: input.effectiveOn,
          apr_basis_points: input.recordedAprBasisPoints,
        },
        { onConflict: "debt_id,effective_on" },
      );
    if (rateError) {
      if (created) {
        await this.client
          .from("debts")
          .delete()
          .eq("user_id", userId)
          .eq("id", debtId);
      }
      throw new Error("Failed to save the debt.");
    }
    return debtId;
  }

  async setDebtActive(
    userId: string,
    debtId: string,
    active: boolean,
  ): Promise<void> {
    const { data, error } = await this.client
      .from("debts")
      .update({ is_active: active })
      .eq("user_id", userId)
      .eq("id", debtId)
      .select("id")
      .maybeSingle();
    if (error) throw new Error("Failed to update the debt.");
    if (!data) throw new DebtNotFoundError();
  }
}

function debtTypeOf(value: string): DebtType {
  return DEBT_TYPES.find((type) => type === value) ?? "other";
}
