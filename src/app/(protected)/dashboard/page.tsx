import { getUser } from "@/lib/supabase/get-user";
import { createClient } from "@/lib/supabase/server";
import { formatCents } from "@/lib/money/format";
import { SafeToSpendService } from "@/server/services/safe-to-spend-service";
import { BudgetRemainingService } from "@/server/services/budget-remaining-service";
import { GoalsService } from "@/server/services/goals-service";
import { SupabaseGoalsRepository } from "@/server/repositories/goals-repository";
import type { AppSupabaseClient } from "@/server/supabase-client";
import { DashboardView } from "@/components/dashboard/dashboard-view";

function progressPercent(current: bigint, target: bigint): number {
  if (target <= 0n) {
    return 0;
  }
  const pct = Number((current * 100n) / target);
  return Math.max(0, Math.min(100, pct));
}

export default async function DashboardPage() {
  const user = await getUser();
  if (!user) {
    return null;
  }

  const supabase = (await createClient()) as unknown as AppSupabaseClient;
  const asOf = new Date().toISOString();
  const asOfDate = asOf.slice(0, 10);

  // Both services read the same funding targets; sharing one repository lets
  // it serve that chain once for this render instead of twice.
  const goalsRepository = new SupabaseGoalsRepository(supabase);
  const safeToSpendService = SafeToSpendService.withSupabaseClient(
    supabase,
    goalsRepository,
  );
  const budgetService = BudgetRemainingService.withSupabaseClient(supabase);
  const goalsService = GoalsService.withSupabaseClient(
    supabase,
    goalsRepository,
  );

  const [safeToSpend, budgetRemaining, goals] = await Promise.all([
    safeToSpendService.calculate(user.id, {
      horizonStart: asOf,
      horizonEnd: asOf,
    }),
    budgetService.calculateForDate(user.id, asOfDate),
    goalsService.listActive(user.id, asOfDate),
  ]);

  return (
    <DashboardView
      safeToSpend={{
        amount: formatCents(safeToSpend.amountCents),
        nextPaycheckDate: safeToSpend.nextPaycheckDate ?? null,
        lineItems: safeToSpend.lineItems.map((item) => ({
          key: `${item.type}-${item.label}`,
          label: item.label,
          amount: formatCents(item.amountCents),
        })),
        warnings: safeToSpend.warnings,
        assumptions: safeToSpend.assumptions,
      }}
      budget={
        budgetRemaining
          ? {
              discretionary: formatCents(
                budgetRemaining.discretionaryRemainingCents,
              ),
              buckets: budgetRemaining.buckets.map((bucket) => ({
                id: bucket.bucketId,
                name: bucket.name,
                type: bucket.bucketType,
                remaining: formatCents(bucket.remainingCents),
              })),
            }
          : null
      }
      goals={goals.map((goal) => {
        const fundingLabel =
          goal.fundingBuckets.length > 0
            ? `Funded by ${goal.fundingBuckets.map((bucket) => bucket.bucketName).join(", ")}`
            : null;
        const trajectory = goal.trajectory;
        const statusLabel =
          trajectory?.status === "funded"
            ? "Funded"
            : trajectory?.status === "on_track"
              ? "On track"
              : trajectory?.status === "off_track"
                ? "Off track"
                : null;
        const trajectoryLabel =
          trajectory?.projectedCompletionDate && statusLabel
            ? `Projected ${trajectory.projectedCompletionDate} · ${statusLabel}`
            : fundingLabel && !trajectory
              ? null
              : statusLabel && goal.fundingBuckets.length > 0
                ? `${statusLabel} · projection`
                : null;

        return {
          id: goal.id,
          name: goal.name,
          current: formatCents(goal.currentCents),
          target: formatCents(goal.targetCents),
          progress: progressPercent(goal.currentCents, goal.targetCents),
          fundingLabel,
          trajectoryLabel,
        };
      })}
    />
  );
}
