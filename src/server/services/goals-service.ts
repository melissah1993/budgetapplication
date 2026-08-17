import { ZodError } from "zod";
import { calculateGoalTrajectory } from "@/domain/goals/goal-trajectory";
import { daysBetweenIsoDates } from "@/lib/dates/utc";
import { bucketFundedGoalLinkSchema } from "@/lib/validation/finance";
import type {
  GoalSummary,
  GoalTrajectoryDebtInput,
  GoalWithTrajectory,
  MoneyCents,
  SafeToSpendObligation,
} from "@/types/finance";
import {
  SupabaseBudgetsRepository,
  type BudgetBucketRecord,
  type BudgetsRepository,
} from "@/server/repositories/budgets-repository";
import {
  SupabaseDebtsRepository,
  type DebtRecord,
  type DebtsRepository,
} from "@/server/repositories/debts-repository";
import {
  SupabaseGoalsRepository,
  type GoalRecord,
  type GoalsRepository,
  type RealizedAllocationRecord,
} from "@/server/repositories/goals-repository";
import type { AppSupabaseClient } from "@/server/supabase-client";

const DEFAULT_PERIOD_DAYS = 14;

export class GoalsService {
  constructor(
    private readonly goals: GoalsRepository,
    private readonly budgets: BudgetsRepository,
    private readonly debts: DebtsRepository,
  ) {}

  static withSupabaseClient(client: AppSupabaseClient): GoalsService {
    return new GoalsService(
      new SupabaseGoalsRepository(client),
      new SupabaseBudgetsRepository(client),
      new SupabaseDebtsRepository(client),
    );
  }

  /**
   * Active goals with a derived (never persisted) trajectory forecast.
   */
  async listActive(
    userId: string,
    asOfDate: string,
  ): Promise<GoalWithTrajectory[]> {
    const goals = await this.goals.listActiveGoals(userId);
    if (goals.length === 0) return [];

    const goalIds = goals.map((goal) => goal.id);
    const buckets = await this.goals.listFundingBucketsForGoals(
      userId,
      goalIds,
    );
    const allocations = await this.goals.listRealizedAllocationsForBuckets(
      userId,
      buckets.map((bucket) => bucket.id),
    );

    const debtIds = goals
      .map((goal) => goal.linkedDebtId)
      .filter((id): id is string => Boolean(id));
    const [debtRecords, rateHistory] = await Promise.all([
      this.debts.listDebtsByIds(userId, debtIds),
      this.debts.listRateHistoryForDebts(userId, debtIds),
    ]);
    const debtById = new Map(debtRecords.map((debt) => [debt.id, debt]));

    return goals.map((goal) => {
      const fundingBuckets = buckets.filter(
        (bucket) => bucket.fundedGoalId === goal.id,
      );
      const fundingAllocations = allocations.filter((allocation) =>
        fundingBuckets.some((bucket) => bucket.id === allocation.bucketId),
      );
      const { rateCentsPerPeriod, periodDays } =
        deriveFundingRate(fundingAllocations);
      const debt = toTrajectoryDebt(
        goal,
        debtById.get(goal.linkedDebtId ?? ""),
        rateHistory.get(goal.linkedDebtId ?? "") ?? [],
      );

      const trajectory = calculateGoalTrajectory({
        goalId: goal.id,
        goalType: goal.goalType,
        targetCents: goal.targetCents,
        currentFundedCents: goal.currentCents,
        targetDate: goal.targetDate,
        fundingRateCentsPerPeriod: rateCentsPerPeriod,
        periodDays,
        asOfDate,
        debt,
      });

      return toGoalWithTrajectory(goal, trajectory);
    });
  }

  listCommittedInHorizon(userId: string): Promise<SafeToSpendObligation[]> {
    return this.goals.listCommittedContributions(userId);
  }

  /**
   * Links a bucket to a compatible goal. `goalId` null clears the link.
   */
  async setBucketFundedGoal(
    userId: string,
    bucketId: string,
    goalId: string | null,
  ): Promise<void> {
    const bucket = await this.budgets.getBucketById(userId, bucketId);
    if (!bucket) {
      throw new Error("Budget bucket not found.");
    }

    if (goalId === null) {
      await this.budgets.setBucketFundedGoalId(userId, bucketId, null);
      return;
    }

    const goal = await this.goals.getGoalById(userId, goalId);
    if (!goal) {
      throw new Error("Goal not found.");
    }

    assertCompatibleBucketGoal(bucket, goal);
    await this.budgets.setBucketFundedGoalId(userId, bucketId, goalId);
  }
}

export function assertCompatibleBucketGoal(
  bucket: Pick<BudgetBucketRecord, "bucketType">,
  goal: Pick<GoalRecord, "goalType" | "id">,
): void {
  try {
    bucketFundedGoalLinkSchema.parse({
      bucketType: bucket.bucketType,
      goalType: goal.goalType,
      fundedGoalId: goal.id,
    });
  } catch (error) {
    if (error instanceof ZodError) {
      throw new Error(
        error.issues[0]?.message ??
          "This bucket type cannot fund this goal type.",
      );
    }
    throw error;
  }
}

function toGoalWithTrajectory(
  goal: GoalRecord,
  trajectory: GoalWithTrajectory["trajectory"],
): GoalWithTrajectory {
  const summary: GoalSummary = {
    id: goal.id,
    name: goal.name,
    targetCents: goal.targetCents,
    currentCents: goal.currentCents,
    status: goal.status,
    priority: goal.priority,
    targetDate: goal.targetDate,
  };
  return {
    ...summary,
    goalType: goal.goalType,
    linkedDebtId: goal.linkedDebtId,
    trajectory,
  };
}

function toTrajectoryDebt(
  goal: GoalRecord,
  debt: DebtRecord | undefined,
  aprHistory: GoalTrajectoryDebtInput["aprHistory"],
): GoalTrajectoryDebtInput | undefined {
  if (goal.goalType !== "debt_payoff" && goal.goalType !== "promo_payoff") {
    return undefined;
  }
  if (!debt) return undefined;
  return {
    balanceCents: debt.balanceCents,
    currentAprBasisPoints: debt.aprBasisPoints,
    aprHistory,
  };
}

function deriveFundingRate(allocations: RealizedAllocationRecord[]): {
  rateCentsPerPeriod: MoneyCents;
  periodDays: number;
} {
  if (allocations.length === 0) {
    return { rateCentsPerPeriod: 0n, periodDays: DEFAULT_PERIOD_DAYS };
  }

  const byPaycheck = new Map<string, MoneyCents>();
  for (const allocation of allocations) {
    const key = allocation.paycheckExpectedOn ?? allocation.id;
    byPaycheck.set(key, (byPaycheck.get(key) ?? 0n) + allocation.amountCents);
  }
  const paycheckTotals = [...byPaycheck.values()];
  const rateCentsPerPeriod =
    paycheckTotals.reduce((sum, value) => sum + value, 0n) /
    BigInt(paycheckTotals.length);

  const dates = [
    ...new Set(
      allocations
        .map((allocation) => allocation.paycheckExpectedOn)
        .filter((date): date is string => Boolean(date)),
    ),
  ].sort();

  let periodDays = DEFAULT_PERIOD_DAYS;
  if (dates.length >= 2) {
    const gaps: number[] = [];
    for (let index = 1; index < dates.length; index += 1) {
      gaps.push(daysBetweenIsoDates(dates[index - 1]!, dates[index]!));
    }
    gaps.sort((a, b) => a - b);
    const median = gaps[Math.floor(gaps.length / 2)] ?? 0;
    if (median > 0) periodDays = median;
  }

  return { rateCentsPerPeriod, periodDays };
}
