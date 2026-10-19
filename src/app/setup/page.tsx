import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getUser } from "@/lib/supabase/get-user";
import { createClient } from "@/lib/supabase/server";
import { isoDateInTimeZone } from "@/lib/dates/time-zone";
import { SupabaseProfilesRepository } from "@/server/repositories/profiles-repository";
import type { AppSupabaseClient } from "@/server/supabase-client";
import { SetupWizard } from "@/components/setup/setup-wizard";
import { accountTypeOptions } from "@/features/accounts";
import {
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
    const typeLabels = new Map(
      accountTypeOptions().map((option) => [option.value, option.label]),
    );
    accounts = (
      await new SupabaseAccountsRepository(supabase).listAccounts(user.id)
    )
      .filter((account) => account.closedAt === null)
      .map((account) => ({
        id: account.id,
        name: account.name,
        accountType: account.accountType,
        role: account.role,
        typeLabel: typeLabels.get(account.accountType) ?? account.accountType,
        // Last four digits only, as on the Accounts screen.
        masked: account.maskedIdentifier
          ? `•••• ${account.maskedIdentifier}`
          : null,
        lastFour: account.maskedIdentifier,
      }));
  }

  return (
    <SetupWizard
      asOfDate={isoDateInTimeZone(new Date(), timeZone)}
      statementOnboarding={statementOnboarding}
      accounts={accounts}
    />
  );
}
