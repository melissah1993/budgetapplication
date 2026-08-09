import { getUser } from "@/lib/supabase/get-user";
import { MissionPanel } from "@/components/ui/mission-panel";

export default async function SettingsPage() {
  const user = await getUser();

  return (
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
  );
}
