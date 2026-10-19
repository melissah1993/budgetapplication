import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getUser } from "@/lib/supabase/get-user";
import { createClient } from "@/lib/supabase/server";
import { isoDateInTimeZone } from "@/lib/dates/time-zone";
import { SupabaseProfilesRepository } from "@/server/repositories/profiles-repository";
import type { AppSupabaseClient } from "@/server/supabase-client";
import { SetupWizard } from "@/components/setup/setup-wizard";
import {
  importAccounts,
  isStatementOnboardingEnabled,
  type OnboardingAccount,
} from "@/features/onboarding";
import { SupabaseAccountsRepository } from "@/server/repositories/accounts-repository";

export const metadata: Metadata = {
  title: "Financial Setup | Mission Control",
  description: "Build your financial plan.",
};

export default async function SetupPage() {
  const user = await getUser();
  if (!user) {
    redirect("/login?redirect=/setup");
  }

  // Users who already completed onboarding skip to the dashboard.
  const supabase = (await createClient()) as unknown as AppSupabaseClient;
  const { timeZone, onboardedAt } = await new SupabaseProfilesRepository(
    supabase,
  ).getSettings(user.id);

  if (onboardedAt) {
    redirect("/dashboard");
  }

  // "Today" comes from the server, in the user's timezone, so the wizard's
  // trajectory preview matches what the dashboard computes after setup.
  const statementOnboarding = isStatementOnboardingEnabled();
  let accounts: OnboardingAccount[] = [];
  if (statementOnboarding) {
    accounts = importAccounts(
      await new SupabaseAccountsRepository(supabase).listAccounts(user.id),
    );
  }

  return (
    <SetupWizard
      asOfDate={isoDateInTimeZone(new Date(), timeZone)}
      statementOnboarding={statementOnboarding}
      accounts={accounts}
    />
  );
}
