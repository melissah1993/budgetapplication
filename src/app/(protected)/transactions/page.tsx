import { getUser } from "@/lib/supabase/get-user";
import { MissionPanel } from "@/components/ui/mission-panel";

export default async function TransactionsPage() {
  const user = await getUser();

  return (
    <MissionPanel
      icon="transactions"
      title="Transactions"
      description="Every credit and debit is a course correction. Soon you'll log, categorize, and review each maneuver in your flight log here."
      email={user?.email ?? undefined}
      objectives={[
        "Import and reconcile account activity",
        "Auto-categorize spending into buckets",
        "Flag anomalies before they knock you off course",
      ]}
    />
  );
}
