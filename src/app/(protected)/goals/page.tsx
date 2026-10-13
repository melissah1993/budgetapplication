import { PlannedFeature } from "@/components/ui/planned-feature";

export default function GoalsPage() {
  return (
    <PlannedFeature
      title="Goals"
      description="Set targets, commit contributions, and track progress toward each goal."
      items={[
        "Define savings targets with deadlines",
        "Commit recurring contributions from a funding bucket",
        "Track progress as you approach each target",
      ]}
    />
  );
}
