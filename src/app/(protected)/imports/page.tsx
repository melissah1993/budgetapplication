import { getUser } from "@/lib/supabase/get-user";
import { MissionPanel } from "@/components/ui/mission-panel";

export default async function ImportsPage() {
  const user = await getUser();

  return (
    <MissionPanel
      icon="imports"
      title="Imports"
      description="Bring your telemetry aboard. Upload statements and let Mission Control map raw data into transactions, ready for review."
      email={user?.email ?? undefined}
      objectives={[
        "Upload CSV and bank statement files",
        "Map columns to the mission data model",
        "Preview and confirm before committing imports",
      ]}
    />
  );
}
