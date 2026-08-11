import { getUser } from "@/lib/supabase/get-user";
import { MissionPanel } from "@/components/ui/mission-panel";

export default async function BudgetsPage() {
  const user = await getUser();

  return (
    <MissionPanel
      icon="budgets"
      title="Budgets"
      description="Budgets keep your spending on trajectory. Divide each horizon into buckets so you always know how much room remains in every category."
      email={user?.email ?? undefined}
      objectives={[
        "Create monthly budget periods and buckets",
        "Track discretionary vs. committed spending",
        "See remaining budget per bucket at a glance",
      ]}
    />
  );
}
