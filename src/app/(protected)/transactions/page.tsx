import { PlannedFeature } from "@/components/ui/planned-feature";

export default function TransactionsPage() {
  return (
    <PlannedFeature
      title="Transactions"
      description="Record, categorize, and review account activity in one place."
      items={[
        "Import and reconcile account activity",
        "Categorize spending into buckets",
        "Flag unusual transactions for review",
      ]}
    />
  );
}
