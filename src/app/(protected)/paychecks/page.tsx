import { PlannedFeature } from "@/components/ui/planned-feature";

export default function PaychecksPage() {
  return (
    <PlannedFeature
      title="Paychecks"
      description="Map out when income arrives so every obligation is funded before the next paycheck."
      items={[
        "Schedule recurring income sources",
        "Project the next paycheck date",
        "Allocate income to buckets and goals",
      ]}
    />
  );
}
