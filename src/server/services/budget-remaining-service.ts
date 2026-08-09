import type { BudgetRemainingResult } from "@/types/finance";
import { calculateBudgetRemaining } from "@/domain/budgets/calculate-budget-remaining";
import {
  SupabaseBudgetsRepository,
  type BudgetsRepository,
} from "@/server/repositories/budgets-repository";
import type { AppSupabaseClient } from "@/server/supabase-client";

export class BudgetRemainingService {
  constructor(private readonly budgets: BudgetsRepository) {}

  static withSupabaseClient(
    client: AppSupabaseClient,
  ): BudgetRemainingService {
    return new BudgetRemainingService(new SupabaseBudgetsRepository(client));
  }

  async calculateForDate(
    userId: string,
    asOfDate: string,
  ): Promise<BudgetRemainingResult | null> {
    const period = await this.budgets.getCurrentMonthlyPeriod(userId, asOfDate);
    if (!period) return null;

    const [targets, spendEntries] = await Promise.all([
      this.budgets.listTargetsForPeriod(userId, period.id),
      this.budgets.listSpendEntriesForPeriod(
        userId,
        period.startsOn,
        period.endsOn,
      ),
    ]);

    return calculateBudgetRemaining({
      periodId: period.id,
      targets,
      spendEntries,
    });
  }
}
