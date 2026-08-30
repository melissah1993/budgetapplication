import { dollarsToCents } from "@/lib/money/serialize";
import { BudgetsService } from "@/server/services/budgets-service";

/** Wizard bucket row — money in whole dollars, same shape as SetupBucketInput. */
export interface SetupBucketPersistInput {
  id: string;
  name: string;
  monthlyTarget: number;
  type: "essential" | "discretionary" | "savings" | "debt";
  limitMode: "none" | "soft" | "hard";
}

/**
 * Inserts first-run buckets and their monthly targets.
 *
 * Bucket ids are generated here, not read back from INSERT. SQL does not
 * promise RETURNING order matches the VALUES list, so zipping that result
 * to the input array by index can put Housing's target on Dining.
 */
export async function persistSetupBuckets(
  budgets: BudgetsService,
  userId: string,
  periodId: string,
  buckets: SetupBucketPersistInput[],
  fundedGoalIdByBucketClientId: Map<string, string>,
): Promise<void> {
  const writes = buckets.map((bucket) => {
    const id = crypto.randomUUID();
    return {
      id,
      name: bucket.name.trim() || "Untitled bucket",
      bucketType: bucket.type,
      fundedGoalId: fundedGoalIdByBucketClientId.get(bucket.id) ?? null,
      plannedCents: dollarsToCents(bucket.monthlyTarget),
      capType: bucket.limitMode,
    };
  });

  await budgets.createBuckets(
    userId,
    writes.map(
      ({ id, name, bucketType, fundedGoalId, plannedCents, capType }) => ({
        id,
        name,
        bucketType,
        fundedGoalId,
        defaultMonthlyTargetCents: plannedCents,
        defaultCapType: capType,
      }),
    ),
  );

  await budgets.createTargets(
    userId,
    periodId,
    writes.map(({ id, plannedCents, capType }) => ({
      bucketId: id,
      plannedCents,
      capType,
    })),
  );
}
