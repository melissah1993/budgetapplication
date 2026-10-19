import { PlannedFeature } from "@/components/ui/planned-feature";
import { ImportsView } from "@/components/imports/imports-view";
import { importListItems } from "@/features/imports/import-list";
import {
  importAccounts,
  isStatementOnboardingEnabled,
} from "@/features/onboarding";
import { getUser } from "@/lib/supabase/get-user";
import { createClient } from "@/lib/supabase/server";
import { SupabaseAccountsRepository } from "@/server/repositories/accounts-repository";
import { SupabaseProfilesRepository } from "@/server/repositories/profiles-repository";
import { ImportService } from "@/server/services/import-service";
import type { AppSupabaseClient } from "@/server/supabase-client";

export default async function ImportsPage() {
  // Imports ship with statement-first onboarding (ONB-14) and stay behind
  // the same switch until it is turned on.
  if (!isStatementOnboardingEnabled()) {
    return (
      <PlannedFeature
        title="Imports"
        description="Upload statements and map the raw data into transactions, ready for review."
        items={[
          "Upload CSV statement files",
          "Map columns to transaction fields",
          "Preview and confirm before committing imports",
        ]}
      />
    );
  }

  const user = await getUser();
  if (!user) {
    return null;
  }

  const supabase = (await createClient()) as unknown as AppSupabaseClient;
  const imports = ImportService.withSupabaseClient(supabase);
  const [records, accountRecords, rules, settings] = await Promise.all([
    imports.listImports(user.id),
    new SupabaseAccountsRepository(supabase).listAccounts(user.id),
    imports.listRules(user.id),
    new SupabaseProfilesRepository(supabase).getSettings(user.id),
  ]);

  // Closed accounts still name the imports they appear in.
  const named = accountRecords.map((account) => ({
    id: account.id,
    name: account.name,
    masked: account.maskedIdentifier
      ? `•••• ${account.maskedIdentifier}`
      : null,
  }));

  return (
    <ImportsView
      items={importListItems(records, named, settings.timeZone)}
      accounts={importAccounts(accountRecords)}
      rules={rules}
    />
  );
}
