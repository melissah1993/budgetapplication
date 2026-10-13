import { PlannedFeature } from "@/components/ui/planned-feature";

export default function ImportsPage() {
  return (
    <PlannedFeature
      title="Imports"
      description="Upload statements and map the raw data into transactions, ready for review."
      items={[
        "Upload CSV statement files",
        "Map columns to transaction fields",
        "Preview and confirm before committing imports",
      ]}
    />
  );
}
