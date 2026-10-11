import { cookies } from "next/headers";
import { getUser } from "@/lib/supabase/get-user";
import { MissionPanel } from "@/components/ui/mission-panel";
import { AppearanceToggle } from "@/components/settings/appearance-toggle";
import {
  COLOR_MODE_COOKIE,
  DEFAULT_COLOR_MODE,
  isColorModePreference,
} from "@/lib/theme/color-mode";

export default async function SettingsPage() {
  const user = await getUser();
  const cookieStore = await cookies();
  const storedColorMode = cookieStore.get(COLOR_MODE_COOKIE)?.value;
  const colorMode = isColorModePreference(storedColorMode)
    ? storedColorMode
    : DEFAULT_COLOR_MODE;

  return (
    <>
      <div style={{ marginBottom: "1.5rem" }}>
        <AppearanceToggle initialMode={colorMode} />
      </div>

      <MissionPanel
        icon="settings"
        title="Settings"
        description="Calibrate your instruments. Manage your commander profile, preferences, and mission parameters from this control panel."
        email={user?.email ?? undefined}
        objectives={[
          "Update commander profile and credentials",
          "Set currency, timezone, and horizon preferences",
          "Manage connected accounts and data",
        ]}
      />
    </>
  );
}
