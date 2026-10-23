import type { AppSupabaseClient } from "@/server/supabase-client";

export class PromotionNotFoundError extends Error {
  constructor() {
    super("That promotional balance can no longer be changed.");
    this.name = "PromotionNotFoundError";
  }
}

export interface PromotionRecord {
  id: string;
  debtId: string;
  balanceCents: bigint;
  expiresOn: string;
  isDeferredInterest: boolean;
}

export interface PromotionWrite {
  id: string | null;
  debtId: string;
  balanceCents: bigint;
  expiresOn: string;
  isDeferredInterest: boolean;
}

export interface PromotionsRepository {
  listPromotions(userId: string): Promise<PromotionRecord[]>;
  savePromotion(userId: string, input: PromotionWrite): Promise<void>;
}

export class SupabasePromotionsRepository implements PromotionsRepository {
  constructor(private readonly client: AppSupabaseClient) {}

  async listPromotions(userId: string): Promise<PromotionRecord[]> {
    const { data, error } = await this.client
      .from("debt_promotions")
      .select("id, debt_id, balance_cents, expires_on, is_deferred_interest")
      .eq("user_id", userId)
      .order("expires_on", { ascending: true });

    if (error) {
      throw new Error("Failed to load promotional balances.");
    }

    return (data ?? []).map((promotion) => ({
      id: promotion.id,
      debtId: promotion.debt_id,
      balanceCents: BigInt(promotion.balance_cents),
      expiresOn: promotion.expires_on,
      isDeferredInterest: promotion.is_deferred_interest,
    }));
  }

  async savePromotion(userId: string, input: PromotionWrite): Promise<void> {
    const values = {
      debt_id: input.debtId,
      balance_cents: Number(input.balanceCents),
      expires_on: input.expiresOn,
      is_deferred_interest: input.isDeferredInterest,
    };

    if (input.id === null) {
      const { error } = await this.client
        .from("debt_promotions")
        .insert({ ...values, user_id: userId });
      if (error) throw new Error("Failed to save the promotional balance.");
      return;
    }

    const { data, error } = await this.client
      .from("debt_promotions")
      .update(values)
      .eq("user_id", userId)
      .eq("id", input.id)
      .select("id")
      .maybeSingle();
    if (error) throw new Error("Failed to save the promotional balance.");
    if (!data) throw new PromotionNotFoundError();
  }
}
