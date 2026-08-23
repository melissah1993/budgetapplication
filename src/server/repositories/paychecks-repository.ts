import type { MoneyCents, SafeToSpendObligation } from "@/types/finance";
import type { AppSupabaseClient } from "@/server/supabase-client";

export interface NextPaycheck {
  id: string;
  expectedOn: string;
  expectedAmountCents: MoneyCents;
  status: string;
}

export interface PaychecksRepository {
  getNextPaycheck(
    userId: string,
    asOfDate: string,
  ): Promise<NextPaycheck | null>;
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

  async getNextPaycheck(
    userId: string,
    asOfDate: string,
  ): Promise<NextPaycheck | null> {
    const { data, error } = await this.client
      .from("paychecks")
      .select("id, expected_on, expected_amount_cents, amount_cents, status")
      .eq("user_id", userId)
      .gte("expected_on", asOfDate)
      .order("expected_on", { ascending: true })
      .limit(1)
      .maybeSingle();

    if (error) {
      throw new Error("Failed to load next paycheck.");
    }
    if (!data) return null;

    return {
      id: data.id,
      expectedOn: data.expected_on,
      expectedAmountCents: BigInt(
        data.expected_amount_cents ?? data.amount_cents,
      ),
      status: data.status,
    };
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
