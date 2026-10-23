import { SupabaseDebtsRepository } from "@/server/repositories/debts-repository";
import {
  PromotionNotFoundError,
  SupabasePromotionsRepository,
  type PromotionRecord,
  type PromotionWrite,
  type PromotionsRepository,
} from "@/server/repositories/debt-promotions-repository";
import type { AppSupabaseClient } from "@/server/supabase-client";

export { PromotionNotFoundError };

export class PromotionDebtError extends Error {
  constructor() {
    super("Choose one of your debts.");
    this.name = "PromotionDebtError";
  }
}

export interface PromotionDebtSource {
  listDebts(userId: string): Promise<{ id: string }[]>;
}

export class PromotionsService {
  constructor(
    private readonly promotions: PromotionsRepository,
    private readonly debts: PromotionDebtSource,
  ) {}

  static withSupabaseClient(client: AppSupabaseClient): PromotionsService {
    return new PromotionsService(
      new SupabasePromotionsRepository(client),
      new SupabaseDebtsRepository(client),
    );
  }

  async list(userId: string): Promise<PromotionRecord[]> {
    return this.promotions.listPromotions(userId);
  }

  async save(userId: string, input: PromotionWrite): Promise<void> {
    const debts = await this.debts.listDebts(userId);
    if (!debts.some((debt) => debt.id === input.debtId)) {
      throw new PromotionDebtError();
    }
    await this.promotions.savePromotion(userId, input);
  }
}

export type { PromotionRecord, PromotionWrite };
