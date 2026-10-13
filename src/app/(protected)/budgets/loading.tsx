import { BUDGETS_DESCRIPTION } from "@/features/budgets";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";

export default function BudgetsLoading() {
  return (
    <>
      <PageHeader title="Budgets" description={BUDGETS_DESCRIPTION} />
      <Card padding="large" role="status" aria-live="polite">
        Loading your plan&hellip;
      </Card>
    </>
  );
}
