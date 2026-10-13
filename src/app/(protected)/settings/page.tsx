import { cookies } from "next/headers";
import { AppearanceToggle } from "@/components/settings/appearance-toggle";
import { PageHeader } from "@/components/ui/page-header";
import { PlannedFeature } from "@/components/ui/planned-feature";
import {
  COLOR_MODE_COOKIE,
  DEFAULT_COLOR_MODE,
  isColorModePreference,
} from "@/lib/theme/color-mode";

const DESCRIPTION = "Manage your profile and preferences.";

export default async function SettingsPage() {
  const cookieStore = await cookies();
  const storedColorMode = cookieStore.get(COLOR_MODE_COOKIE)?.value;
  const colorMode = isColorModePreference(storedColorMode)
    ? storedColorMode
    : DEFAULT_COLOR_MODE;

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
