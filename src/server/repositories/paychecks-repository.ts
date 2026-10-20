import {
  PROJECTED_CADENCES,
  WEEKEND_RULES,
  type PaySchedule,
  type PayScheduleRecord,
  type ProjectedCadence,
  type WeekendRule,
} from "@/domain/paychecks/schedule";
import { toDbCents } from "@/lib/money/serialize";
import type { MoneyCents, SafeToSpendObligation } from "@/types/finance";
import type { AppSupabaseClient } from "@/server/supabase-client";

/** No such pay schedule for this user. */
export class PayScheduleNotFoundError extends Error {
  constructor() {
    super("Pay schedule not found.");
    this.name = "PayScheduleNotFoundError";
  }
}

export type { PayScheduleRecord };

export interface PayScheduleWrite extends PaySchedule {
  /** Null creates a schedule. */
  id: string | null;
  name: string;
  amountCents: MoneyCents;
}

const SCHEDULE_COLUMNS =
  "id, name, cadence, anchor_date, pay_day, second_pay_day, weekend_rule, amount_cents, is_active";

export interface PaychecksRepository {
  /**
   * Schedules the app can project paydays for. Irregular and manual rows
   * have no dates to project, and the app does not create them.
   */
  listSchedules(userId: string): Promise<PayScheduleRecord[]>;
  saveSchedule(userId: string, input: PayScheduleWrite): Promise<string>;
  setScheduleActive(
    userId: string,
    scheduleId: string,
    active: boolean,
  ): Promise<void>;
  deleteSchedule(userId: string, scheduleId: string): Promise<void>;
  listCommittedAllocationsInHorizon(
    userId: string,
    horizonEndDate: string,
  ): Promise<{
    savings: SafeToSpendObligation[];
    goals: SafeToSpendObligation[];
    extraDebt: SafeToSpendObligation[];
    confirmedIncomeCents: MoneyCents;
  }>;
}

export class SupabasePaychecksRepository implements PaychecksRepository {
  constructor(private readonly client: AppSupabaseClient) {}

  async listSchedules(userId: string): Promise<PayScheduleRecord[]> {
    const { data, error } = await this.client
      .from("paycheck_schedules")
      .select(SCHEDULE_COLUMNS)
      .eq("user_id", userId)
      .in("cadence", [...PROJECTED_CADENCES])
      .order("created_at", { ascending: true });

    if (error) {
      throw new Error("Failed to load pay schedules.");
    }

    return (data ?? []).map((row) => ({
      id: row.id,
      name: row.name,
      cadence: row.cadence as ProjectedCadence,
      anchorDate: row.anchor_date,
      payDay: row.pay_day,
      secondPayDay: row.second_pay_day,
      weekendRule: (WEEKEND_RULES as readonly string[]).includes(
        row.weekend_rule,
      )
        ? (row.weekend_rule as WeekendRule)
        : "none",
      amountCents: BigInt(row.amount_cents),
      isActive: row.is_active,
    }));
  }

  async saveSchedule(userId: string, input: PayScheduleWrite): Promise<string> {
    const values = {
      name: input.name,
      cadence: input.cadence,
      anchor_date: input.anchorDate,
      pay_day: input.payDay,
      second_pay_day: input.secondPayDay,
      weekend_rule: input.weekendRule,
      amount_cents: toDbCents(input.amountCents),
    };

    if (input.id === null) {
      const { data, error } = await this.client
        .from("paycheck_schedules")
        .insert({ ...values, user_id: userId })
        .select("id")
        .single();
      if (error || !data) throw new Error("Failed to save the pay schedule.");
      return data.id;
    }

    const { data, error } = await this.client
      .from("paycheck_schedules")
      .update(values)
      .eq("user_id", userId)
      .eq("id", input.id)
      .select("id")
      .maybeSingle();
    if (error) throw new Error("Failed to save the pay schedule.");
    if (!data) throw new PayScheduleNotFoundError();
    return data.id;
  }

  async setScheduleActive(
    userId: string,
    scheduleId: string,
    active: boolean,
  ): Promise<void> {
    const { data, error } = await this.client
      .from("paycheck_schedules")
      .update({ is_active: active })
      .eq("user_id", userId)
      .eq("id", scheduleId)
      .select("id")
      .maybeSingle();
    if (error) throw new Error("Failed to update the pay schedule.");
    if (!data) throw new PayScheduleNotFoundError();
  }

  async deleteSchedule(userId: string, scheduleId: string): Promise<void> {
    const { data, error } = await this.client
      .from("paycheck_schedules")
      .delete()
      .eq("user_id", userId)
      .eq("id", scheduleId)
      .select("id")
      .maybeSingle();
    if (error) throw new Error("Failed to delete the pay schedule.");
    if (!data) throw new PayScheduleNotFoundError();
  }

  async listCommittedAllocationsInHorizon(
    userId: string,
    horizonEndDate: string,
  ): Promise<{
    savings: SafeToSpendObligation[];
    goals: SafeToSpendObligation[];
    extraDebt: SafeToSpendObligation[];
    confirmedIncomeCents: MoneyCents;
  }> {
    const { data: paychecks, error: paycheckError } = await this.client
      .from("paychecks")
      .select("id, expected_on, expected_amount_cents, amount_cents, status")
      .eq("user_id", userId)
      .lte("expected_on", horizonEndDate);

    if (paycheckError) {
      throw new Error("Failed to load paychecks for horizon.");
    }

    const received = (paychecks ?? []).filter(
      (paycheck) => paycheck.status === "received",
    );
    const confirmedIncomeCents = received.reduce(
      (sum, paycheck) =>
        sum + BigInt(paycheck.expected_amount_cents ?? paycheck.amount_cents),
      0n,
    );

    const paycheckIds = (paychecks ?? []).map((paycheck) => paycheck.id);
    if (paycheckIds.length === 0) {
      return {
        savings: [],
        goals: [],
        extraDebt: [],
        confirmedIncomeCents,
      };
    }

    const { data: allocations, error: allocationError } = await this.client
      .from("paycheck_allocations")
      .select("id, label, amount_cents, allocation_type, status, bucket_id")
      .eq("user_id", userId)
      .in("paycheck_id", paycheckIds)
      .in("status", ["planned", "reserved", "transferred"]);

    if (allocationError) {
      throw new Error("Failed to load paycheck allocations.");
    }

    const savings: SafeToSpendObligation[] = [];
    const goals: SafeToSpendObligation[] = [];
    const extraDebt: SafeToSpendObligation[] = [];

    for (const allocation of allocations ?? []) {
      const obligation: SafeToSpendObligation = {
        id: allocation.id,
        label: allocation.label,
        amountCents: BigInt(allocation.amount_cents),
        sourceBucketId: allocation.bucket_id ?? undefined,
      };
      if (allocation.allocation_type === "savings") savings.push(obligation);
      if (allocation.allocation_type === "goal") goals.push(obligation);
      if (allocation.allocation_type === "extra_debt")
        extraDebt.push(obligation);
    }

    return { savings, goals, extraDebt, confirmedIncomeCents };
  }
}
