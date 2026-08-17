import {
  SupabaseDebtsRepository,
  type DebtsRepository,
} from "@/server/repositories/debts-repository";
import type { AppSupabaseClient } from "@/server/supabase-client";
import { basisPointsSchema } from "@/lib/validation/finance";

export class DebtsService {
  constructor(private readonly debts: DebtsRepository) {}

  static withSupabaseClient(client: AppSupabaseClient): DebtsService {
    return new DebtsService(new SupabaseDebtsRepository(client));
  }

  /**
   * Persists a new APR and a debt_rate_history row in the same transaction.
   */
  async setApr(
    userId: string,
    debtId: string,
    aprBasisPoints: number,
    effectiveAt: string,
  ): Promise<{ historyId: string | null }> {
    basisPointsSchema.parse(aprBasisPoints);
    return this.debts.applyAprChange(
      userId,
      debtId,
      aprBasisPoints,
      effectiveAt,
    );
  }
}
