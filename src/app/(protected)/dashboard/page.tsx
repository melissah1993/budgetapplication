import { getUser } from "@/lib/supabase/get-user";
import { createClient } from "@/lib/supabase/server";
import { isoDateInTimeZone } from "@/lib/dates/time-zone";
import { buildDashboardViewModel } from "@/features/dashboard";
import type { DashboardActivityInput } from "@/features/dashboard/activity";
import { isStatementOnboardingEnabled } from "@/features/onboarding";
import { horizonForUserToday } from "@/domain/cash-flow/safe-to-spend";
import { parseLedgerFilter } from "@/lib/validation/ledger";
import { SafeToSpendService } from "@/server/services/safe-to-spend-service";
import { BudgetRemainingService } from "@/server/services/budget-remaining-service";
import { GoalsService } from "@/server/services/goals-service";
import { AccountsService } from "@/server/services/accounts-service";
import { BillsService } from "@/server/services/bills-service";
import { LedgerService } from "@/server/services/ledger-service";
import { SupabaseGoalsRepository } from "@/server/repositories/goals-repository";
import { SupabaseProfilesRepository } from "@/server/repositories/profiles-repository";
import type { LedgerRecord } from "@/server/repositories/transactions-repository";
import type { AppSupabaseClient } from "@/server/supabase-client";
import type { TransactionRecord } from "@/types/finance";
import { DashboardView } from "@/components/dashboard/dashboard-view";

function toTransaction(row: LedgerRecord): TransactionRecord {
  return {
    id: row.id,
    transactionType: row.transactionType,
    amountCents: row.amountCents,
    occurredAt: row.occurredOn,
    accountId: row.accountId,
    bucketId: row.bucketId,
    status: row.status,
    isExcludedFromSpending: row.isExcludedFromSpending,
  };
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await getUser();
  if (!user) {
    return null;
  }
  const requestedMonth = parseLedgerFilter(await searchParams).month;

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
  const currentMonth = asOfDate.slice(0, 7);
  const reportingMonth =
    requestedMonth !== null && requestedMonth <= currentMonth
      ? requestedMonth
      : currentMonth;

  const [safeToSpend, budget, goals, accounts, bills, ledger] =
    await Promise.all([
      safeToSpendService.assess(user.id, horizonForUserToday(asOfDate)),
      // Before setup there is no plan, only the signup starter buckets. Reading
      // the budget would materialize a month of $0 targets for them. The date
      // stays today: a past month must not write the current plan into history.
      setupIncomplete
        ? null
        : budgetService.calculateForDate(user.id, asOfDate),
      goalsService.listActive(user.id, asOfDate),
      AccountsService.withSupabaseClient(supabase).overview(user.id),
      BillsService.withSupabaseClient(supabase).overview(user.id),
      LedgerService.withSupabaseClient(supabase).dashboardWindow(
        user.id,
        reportingMonth,
      ),
    ]);

  const activity: DashboardActivityInput = {
    reportingMonth,
    currentMonth,
    span: ledger.span,
    buckets: ledger.buckets.map((bucket) => ({
      id: bucket.id,
      name: bucket.name,
    })),
    months: ledger.months.map((month) => ({
      month: month.month,
      truncated: month.truncated,
      transactions: month.records.map(toTransaction),
    })),
  };

  return (
    <DashboardView
      {...buildDashboardViewModel({
        setupIncomplete,
        safeToSpend,
        budget,
        goals,
        cashGroups: accounts.groups,
        activity,
        bills,
        asOfDate,
        canImport: isStatementOnboardingEnabled(),
      })}
    />
  );
}
