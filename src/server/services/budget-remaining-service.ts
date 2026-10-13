import type { BudgetRemainingResult } from "@/types/finance";
import { calculateBudgetRemaining } from "@/domain/budgets/calculate-budget-remaining";
import {
  SupabaseBudgetsRepository,
  type BudgetsRepository,
} from "@/server/repositories/budgets-repository";
import type { AppSupabaseClient } from "@/server/supabase-client";

export class BudgetRemainingService {
  constructor(private readonly budgets: BudgetsRepository) {}

  static withSupabaseClient(client: AppSupabaseClient): BudgetRemainingService {
    return new BudgetRemainingService(new SupabaseBudgetsRepository(client));
  }

  /**
   * Planned vs actual for the month containing `asOfDate`. Materializes that
   * month's period from the recurring plan on first read, so a new month is
   * never empty. Call it with today's date only: materializing a past month
   * would write the current plan into history.
   */
  async calculateForDate(
    userId: string,
    asOfDate: string,
  ): Promise<BudgetRemainingResult> {
    const period = await this.budgets.ensureMonthlyPeriod(userId, asOfDate);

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
