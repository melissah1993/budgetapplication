import {
  BILL_AMOUNT_KINDS,
  BILL_FREQUENCIES,
  type BillAmountKind,
  type BillFrequency,
  type BillRecord,
} from "@/domain/cash-flow/bills";
import {
  FUNDING_STRATEGIES,
  type FundedBill,
  type FundingStrategy,
} from "@/domain/cash-flow/bill-funding";
import { toDbCents } from "@/lib/money/serialize";
import type { MoneyCents } from "@/types/finance";
import type { AppSupabaseClient } from "@/server/supabase-client";

export type { BillRecord, FundedBill };

/** No such bill for this user. */
export class BillNotFoundError extends Error {
  constructor() {
    super("Bill not found.");
    this.name = "BillNotFoundError";
  }
}

export interface BillWrite {
  /** Null creates a bill. */
  id: string | null;
  name: string;
  amountCents: MoneyCents;
  amountKind: BillAmountKind;
  frequency: BillFrequency;
  dueDay: number;
  dueMonth: number | null;
  paymentAccountId: string;
  isEssential: boolean;
  isAutopay: boolean;
  strategy: FundingStrategy;
  /** The pay schedule it's paid from; null means any. */
  scheduleId: string | null;
}

const BILL_COLUMNS =
  "id, name, amount_cents, amount_kind, frequency, due_day_of_month, due_month, payment_account_id, is_essential, is_autopay, is_committed, is_active, assignment_strategy, funding_schedule_id";

export interface BillsRepository {
  /** Active recurring bills on file, committed or not. */
  countActiveBills(userId: string): Promise<number>;
  /**
   * Every bill with a due date the app can project. Rows from before due
   * dates were required, with no due day, are left out.
   */
  listBills(userId: string): Promise<FundedBill[]>;
  saveBill(userId: string, input: BillWrite): Promise<string>;
  setBillActive(userId: string, billId: string, active: boolean): Promise<void>;
  deleteBill(userId: string, billId: string): Promise<void>;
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

  async listBills(userId: string): Promise<FundedBill[]> {
    const { data, error } = await this.client
      .from("recurring_bills")
      .select(BILL_COLUMNS)
      .eq("user_id", userId)
      .in("frequency", [...BILL_FREQUENCIES])
      .not("due_day_of_month", "is", null)
      .order("created_at", { ascending: true });

    if (error) {
      throw new Error("Failed to load recurring bills.");
    }

    return (data ?? []).map((row) => ({
      id: row.id,
      name: row.name,
      amountCents: BigInt(row.amount_cents),
      amountKind: (BILL_AMOUNT_KINDS as readonly string[]).includes(
        row.amount_kind,
      )
        ? (row.amount_kind as BillAmountKind)
        : "fixed",
      frequency: row.frequency as BillFrequency,
      dueDay: row.due_day_of_month!,
      // A quarterly or annual row from before due months existed reads as January.
      dueMonth: row.frequency === "monthly" ? null : (row.due_month ?? 1),
      paymentAccountId: row.payment_account_id,
      isEssential: row.is_essential,
      isAutopay: row.is_autopay,
      isCommitted: row.is_committed,
      isActive: row.is_active,
      strategy: (FUNDING_STRATEGIES as readonly string[]).includes(
        row.assignment_strategy,
      )
        ? (row.assignment_strategy as FundingStrategy)
        : "before_due",
      scheduleId: row.funding_schedule_id,
    }));
  }

  async saveBill(userId: string, input: BillWrite): Promise<string> {
    const values = {
      name: input.name,
      amount_cents: toDbCents(input.amountCents),
      amount_kind: input.amountKind,
      frequency: input.frequency,
      due_day_of_month: input.dueDay,
      due_month: input.dueMonth,
      payment_account_id: input.paymentAccountId,
      is_essential: input.isEssential,
      is_autopay: input.isAutopay,
      assignment_strategy: input.strategy,
      funding_schedule_id: input.scheduleId,
    };

    if (input.id === null) {
      const { data, error } = await this.client
        .from("recurring_bills")
        .insert({ ...values, user_id: userId })
        .select("id")
        .single();
      if (error || !data) throw new Error("Failed to save the bill.");
      return data.id;
    }

    const { data, error } = await this.client
      .from("recurring_bills")
      .update(values)
      .eq("user_id", userId)
      .eq("id", input.id)
      .select("id")
      .maybeSingle();
    if (error) throw new Error("Failed to save the bill.");
    if (!data) throw new BillNotFoundError();
    return data.id;
  }

  async setBillActive(
    userId: string,
    billId: string,
    active: boolean,
  ): Promise<void> {
    const { data, error } = await this.client
      .from("recurring_bills")
      .update({ is_active: active })
      .eq("user_id", userId)
      .eq("id", billId)
      .select("id")
      .maybeSingle();
    if (error) throw new Error("Failed to update the bill.");
    if (!data) throw new BillNotFoundError();
  }

  async deleteBill(userId: string, billId: string): Promise<void> {
    const { data, error } = await this.client
      .from("recurring_bills")
      .delete()
      .eq("user_id", userId)
      .eq("id", billId)
      .select("id")
      .maybeSingle();
    if (error) throw new Error("Failed to delete the bill.");
    if (!data) throw new BillNotFoundError();
  }
}
