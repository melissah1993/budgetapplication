import NextLink from "next/link";
import { StackIcon } from "@primer/octicons-react";
import { getUser } from "@/lib/supabase/get-user";
import { createClient } from "@/lib/supabase/server";
import { isoDateInTimeZone } from "@/lib/dates/time-zone";
import { BUDGETS_DESCRIPTION, buildBudgetsViewModel } from "@/features/budgets";
import { SupabaseProfilesRepository } from "@/server/repositories/profiles-repository";
import { BudgetsService } from "@/server/services/budgets-service";
import type { AppSupabaseClient } from "@/server/supabase-client";
import { BudgetsView } from "@/components/budgets/budgets-view";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";

export default async function BudgetsPage() {
  const user = await getUser();
  if (!user) {
    return null;
  }

  const supabase = (await createClient()) as unknown as AppSupabaseClient;
  const { timeZone, onboardedAt } = await new SupabaseProfilesRepository(
    supabase,
  ).getSettings(user.id);

  // Before setup there is no plan, only the signup starter buckets. Listing
  // them would open a month of $0 targets and present it as the user's plan.
  if (!onboardedAt) {
    return (
      <>
        <PageHeader title="Budgets" description={BUDGETS_DESCRIPTION} />
        <EmptyState
          icon={StackIcon}
          variant="outlined"
          title="No plan yet"
          description="Finish financial setup to create your buckets and monthly amounts."
          action={<NextLink href="/setup">Finish setup</NextLink>}
        />
      </>
    );
  }

  // "Today" in the user's timezone decides which month's plan this is.
  const plan = await BudgetsService.withSupabaseClient(supabase).listPlan(
    user.id,
    isoDateInTimeZone(new Date(), timeZone),
  );

  return <BudgetsView {...buildBudgetsViewModel(plan)} />;
}
