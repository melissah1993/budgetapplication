import { AppearanceToggle } from "@/components/settings/appearance-toggle";
import { CashBufferForm } from "@/components/settings/cash-buffer-form";
import { DataExport } from "@/components/settings/data-export";
import { DeleteAccount } from "@/components/settings/delete-account";
import { PageHeader } from "@/components/ui/page-header";
import { PlannedFeature } from "@/components/ui/planned-feature";
import { readColorMode } from "@/lib/theme/read-color-mode";
import { getUser } from "@/lib/supabase/get-user";
import { createClient } from "@/lib/supabase/server";
import { SupabaseProfilesRepository } from "@/server/repositories/profiles-repository";
import type { AppSupabaseClient } from "@/server/supabase-client";

const DESCRIPTION = "Manage your profile and preferences.";

export default async function SettingsPage() {
  const user = await getUser();
  if (!user) return null;

  const supabase = (await createClient()) as unknown as AppSupabaseClient;
  const [colorMode, bufferCents] = await Promise.all([
    readColorMode(),
    new SupabaseProfilesRepository(supabase).getRequiredCashBufferCents(
      user.id,
    ),
  ]);

  return (
    <>
      <PageHeader title="Settings" description={DESCRIPTION} />

      <div style={{ marginBottom: "var(--mc-space-5)" }}>
        <AppearanceToggle initialMode={colorMode} />
      </div>

      <div style={{ marginBottom: "var(--mc-space-5)" }}>
        <CashBufferForm initialCents={bufferCents.toString()} />
      </div>

      <div style={{ marginBottom: "var(--mc-space-5)" }}>
        <DataExport />
      </div>

      <div style={{ marginBottom: "var(--mc-space-5)" }}>
        <DeleteAccount />
      </div>

      <PlannedFeature
        hideHeader
        title="Settings"
        description={DESCRIPTION}
        items={[
          "Update profile and credentials",
          "Set currency, timezone, and paycheck preferences",
          "Manage connected accounts and data",
        ]}
      />
    </>
  );
}
