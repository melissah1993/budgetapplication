import { getUser } from "@/lib/supabase/get-user";
import { MissionPanel } from "@/components/ui/mission-panel";

export default async function GoalsPage() {
  const user = await getUser();

  return (
    <MissionPanel
      icon="goals"
      title="Goals"
      description="Goals are your mission objectives. Set your targets, commit contributions, and track every milestone on the way to orbit."
      email={user?.email ?? undefined}
      objectives={[
        "Define savings targets with deadlines",
        "Commit automatic contributions each horizon",
        "Celebrate milestones as you approach the target",
      ]}
    />
  );
}
