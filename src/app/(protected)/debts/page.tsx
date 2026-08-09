import { getUser } from "@/lib/supabase/get-user";
import { MissionPanel } from "@/components/ui/mission-panel";

export default async function DebtsPage() {
  const user = await getUser();

  return (
    <MissionPanel
      icon="debts"
      title="Debts"
      description="Debt is the gravity holding you down. Chart a payoff trajectory and watch each balance burn down until you reach escape velocity."
      email={user?.email ?? undefined}
      objectives={[
        "Track balances, rates, and minimums",
        "Compare avalanche vs. snowball burn plans",
        "Forecast your debt-free launch date",
      ]}
    />
  );
}
