import { getUser } from "@/lib/supabase/get-user";
import { MissionPanel } from "@/components/ui/mission-panel";

export default async function PaychecksPage() {
  const user = await getUser();

  return (
    <MissionPanel
      icon="paychecks"
      title="Paychecks"
      description="Paychecks are your mission deliveries. Map out when income lands so every horizon is fully funded before the next paycheck."
      email={user?.email ?? undefined}
      objectives={[
        "Schedule recurring income sources",
        "Project the next paycheck horizon",
        "Allocate incoming income to buckets and goals",
      ]}
    />
  );
}
