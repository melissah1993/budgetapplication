import { AppearanceToggle } from "@/components/settings/appearance-toggle";
import { PageHeader } from "@/components/ui/page-header";
import { PlannedFeature } from "@/components/ui/planned-feature";
import { readColorMode } from "@/lib/theme/read-color-mode";

const DESCRIPTION = "Manage your profile and preferences.";

export default async function SettingsPage() {
  const colorMode = await readColorMode();

  return (
    <>
      <PageHeader title="Settings" description={DESCRIPTION} />

      <div style={{ marginBottom: "var(--mc-space-5)" }}>
        <AppearanceToggle initialMode={colorMode} />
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
