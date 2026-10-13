import { PlannedFeature } from "@/components/ui/planned-feature";

export default function DebtsPage() {
  return (
    <PlannedFeature
      title="Debts"
      description="Track every balance and compare payoff strategies to see a projected debt-free date."
      items={[
        "Track balances, rates, and minimums",
        "Compare avalanche and snowball payoff plans",
        "Project your debt-free date",
      ]}
    />
  );
}
