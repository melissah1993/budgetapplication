import { GOALS_DESCRIPTION } from "@/features/goals";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";

export default function GoalsLoading() {
  return (
    <>
      <PageHeader title="Goals" description={GOALS_DESCRIPTION} />
      <Card padding="large" role="status" aria-live="polite">
        Loading your goals&hellip;
      </Card>
    </>
  );
}
