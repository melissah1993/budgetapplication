import NextLink from "next/link";
import { GoalIcon } from "@primer/octicons-react";
import { getUser } from "@/lib/supabase/get-user";
import { createClient } from "@/lib/supabase/server";
import { isoDateInTimeZone } from "@/lib/dates/time-zone";
import { GOALS_DESCRIPTION, buildGoalsViewModel } from "@/features/goals";
import { SupabaseProfilesRepository } from "@/server/repositories/profiles-repository";
import { DebtsService } from "@/server/services/debts-service";
import { BudgetsService } from "@/server/services/budgets-service";
import { GoalsService } from "@/server/services/goals-service";
import type { AppSupabaseClient } from "@/server/supabase-client";
import { GoalsView } from "@/components/goals/goals-view";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";

export default async function GoalsPage() {
  const user = await getUser();
  if (!user) {
    return null;
  }

  const supabase = (await createClient()) as unknown as AppSupabaseClient;
  const { timeZone, onboardedAt } = await new SupabaseProfilesRepository(
    supabase,
  ).getSettings(user.id);

  // Before setup there are no goals and no plan to fund them from.
  if (!onboardedAt) {
    return (
      <>
        <PageHeader title="Goals" description={GOALS_DESCRIPTION} />
        <EmptyState
          icon={GoalIcon}
          variant="outlined"
          title="No goals yet"
          description="Finish financial setup to create your goals and the buckets that fund them."
          action={<NextLink href="/setup">Finish setup</NextLink>}
        />
      </>
    );
  }

  // "Today" in the user's timezone decides which month's plan funds the goals.
  const asOfDate = isoDateInTimeZone(new Date(), timeZone);
  const [goals, plan, debts] = await Promise.all([
    GoalsService.withSupabaseClient(supabase).listAll(user.id, asOfDate),
    // The same plan the Budgets tab shows: its buckets are the funding choices.
    BudgetsService.withSupabaseClient(supabase).listPlan(user.id, asOfDate),
    DebtsService.withSupabaseClient(supabase).list(user.id),
  ]);

  return (
    <GoalsView
      {...buildGoalsViewModel(
        goals,
        plan,
        debts.map((debt) => ({ id: debt.id, name: debt.name })),
      )}
    />
  );
}
