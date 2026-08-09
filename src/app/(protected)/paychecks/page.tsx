import { getUser } from "@/lib/supabase/get-user";
import { MissionPanel } from "@/components/ui/mission-panel";

export default async function PaychecksPage() {
  const user = await getUser();

  return (
    <MissionPanel
      icon="paychecks"
      title="Paychecks"
      description="Paychecks are your fuel deliveries. Map out when income lands so every horizon is fully fueled before the next burn."
      email={user?.email ?? undefined}
      objectives={[
        "Schedule recurring income sources",
        "Project the next paycheck horizon",
        "Allocate incoming fuel to buckets and goals",
      ]}
    />
  );
}
