import { getUser } from "@/lib/supabase/get-user";
import { createClient } from "@/lib/supabase/server";
import { formatCents } from "@/lib/money/format";
import { SafeToSpendService } from "@/server/services/safe-to-spend-service";
import { BudgetRemainingService } from "@/server/services/budget-remaining-service";
import { GoalsService } from "@/server/services/goals-service";
import type { AppSupabaseClient } from "@/server/supabase-client";

export default async function DashboardPage() {
  const user = await getUser();
  if (!user) {
    return null;
  }

  const supabase = (await createClient()) as unknown as AppSupabaseClient;
  const asOf = new Date().toISOString();
  const asOfDate = asOf.slice(0, 10);

  const safeToSpendService = SafeToSpendService.withSupabaseClient(supabase);
  const budgetService = BudgetRemainingService.withSupabaseClient(supabase);
  const goalsService = GoalsService.withSupabaseClient(supabase);

  const [safeToSpend, budgetRemaining, goals] = await Promise.all([
    safeToSpendService.calculate(user.id, {
      horizonStart: asOf,
      horizonEnd: asOf,
    }),
    budgetService.calculateForDate(user.id, asOfDate),
    goalsService.listActive(user.id),
  ]);

  return (
    <section className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold">Dashboard</h1>
        <p className="mt-2 text-neutral-600">
          Authenticated as {user.email}. Projections below use labeled
          assumptions — not guarantees.
        </p>
      </div>

      <div className="space-y-3">
        <h2 className="text-lg font-medium">Safe to spend</h2>
        <p className="text-3xl font-semibold tabular-nums">
          {formatCents(safeToSpend.amountCents)}
        </p>
        <p className="text-sm text-neutral-600">
          Next paycheck horizon: {safeToSpend.nextPaycheckDate ?? "not set"}
        </p>
        <ul className="space-y-1 text-sm">
          {safeToSpend.lineItems.map((item) => (
            <li
              key={`${item.type}-${item.label}`}
              className="flex justify-between gap-4"
            >
              <span>{item.label}</span>
              <span className="tabular-nums">
                {formatCents(item.amountCents)}
              </span>
            </li>
          ))}
        </ul>
        {safeToSpend.warnings.length > 0 ? (
          <ul className="text-sm text-amber-800">
            {safeToSpend.warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        ) : null}
        <details className="text-sm text-neutral-600">
          <summary>Assumptions</summary>
          <ul className="mt-2 list-disc pl-5">
            {safeToSpend.assumptions.map((assumption) => (
              <li key={assumption}>{assumption}</li>
            ))}
          </ul>
        </details>
      </div>

      <div className="space-y-3">
        <h2 className="text-lg font-medium">Budget remaining</h2>
        {budgetRemaining ? (
          <>
            <p className="text-2xl font-semibold tabular-nums">
              Discretionary:{" "}
              {formatCents(budgetRemaining.discretionaryRemainingCents)}
            </p>
            <p className="text-sm text-neutral-600">
              Technically safe to spend and discretionary budget remaining are
              different numbers.
            </p>
            <ul className="space-y-1 text-sm">
              {budgetRemaining.buckets.map((bucket) => (
                <li
                  key={bucket.bucketId}
                  className="flex justify-between gap-4"
                >
                  <span>
                    {bucket.name} ({bucket.bucketType})
                  </span>
                  <span className="tabular-nums">
                    {formatCents(bucket.remainingCents)} left
                  </span>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="text-sm text-neutral-600">
            No monthly budget period configured for today.
          </p>
        )}
      </div>

      <div className="space-y-3">
        <h2 className="text-lg font-medium">Active goals</h2>
        {goals.length === 0 ? (
          <p className="text-sm text-neutral-600">
            No active goals yet. Committed goal contributions still reduce
            safe-to-spend when allocated.
          </p>
        ) : (
          <ul className="space-y-1 text-sm">
            {goals.map((goal) => (
              <li key={goal.id} className="flex justify-between gap-4">
                <span>{goal.name}</span>
                <span className="tabular-nums">
                  {formatCents(goal.currentCents)} /{" "}
                  {formatCents(goal.targetCents)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
