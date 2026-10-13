import { PlannedFeature } from "@/components/ui/planned-feature";

export default function BudgetsPage() {
  return (
    <PlannedFeature
      title="Budgets"
      description="Budgets divide your spending into buckets so you always know how much room remains in each one."
      items={[
        "Create monthly budget periods and buckets",
        "Track discretionary vs. committed spending",
        "See remaining budget per bucket at a glance",
      ]}
    />
  );
}
