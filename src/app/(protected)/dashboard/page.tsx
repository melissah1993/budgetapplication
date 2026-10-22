import { getUser } from "@/lib/supabase/get-user";
import { createClient } from "@/lib/supabase/server";
import { isoDateInTimeZone } from "@/lib/dates/time-zone";
import { buildDashboardViewModel } from "@/features/dashboard";
import { horizonForUserToday } from "@/domain/cash-flow/safe-to-spend";
import { SafeToSpendService } from "@/server/services/safe-to-spend-service";
import { BudgetRemainingService } from "@/server/services/budget-remaining-service";
import { GoalsService } from "@/server/services/goals-service";
import { SupabaseGoalsRepository } from "@/server/repositories/goals-repository";
import { SupabaseProfilesRepository } from "@/server/repositories/profiles-repository";
import type { AppSupabaseClient } from "@/server/supabase-client";
import { DashboardView } from "@/components/dashboard/dashboard-view";

export default async function DashboardPage() {
  const user = await getUser();
  if (!user) {
    return null;
  }

  const supabase = (await createClient()) as unknown as AppSupabaseClient;
  const now = new Date();

  // "Today" is the user's calendar date, not the server's: it decides which
  // month's plan is current. Nothing else in the app links back to /setup, so
  // the same read drives the "finish setup" prompt.
  const { timeZone, onboardedAt } = await new SupabaseProfilesRepository(
    supabase,
  ).getSettings(user.id);
  const asOfDate = isoDateInTimeZone(now, timeZone);
  const setupIncomplete = !onboardedAt;

  // Both services read the same funding targets; sharing one repository lets
  // it serve that chain once for this render instead of twice.
  const goalsRepository = new SupabaseGoalsRepository(supabase);
  const safeToSpendService = SafeToSpendService.withSupabaseClient(
    supabase,
    goalsRepository,
  );
  const budgetService = BudgetRemainingService.withSupabaseClient(supabase);
  const goalsService = GoalsService.withSupabaseClient(
    supabase,
    goalsRepository,
  );

  const [safeToSpend, budget, goals] = await Promise.all([
    safeToSpendService.assess(user.id, horizonForUserToday(asOfDate)),
    // Before setup there is no plan, only the signup starter buckets. Reading
    // the budget would materialize a month of $0 targets for them.
    setupIncomplete ? null : budgetService.calculateForDate(user.id, asOfDate),
    goalsService.listActive(user.id, asOfDate),
  ]);

  return (
    <DashboardView
      {...buildDashboardViewModel({
        setupIncomplete,
        safeToSpend,
        budget,
        goals,
      })}
    />
  );
}
