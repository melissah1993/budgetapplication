import { bucketGoalCompatibilityError } from "@/domain/goals/bucket-goal-compatibility";
import { resolveEffectiveTarget } from "@/domain/budgets/resolve-effective-target";
import { parseUtcDate } from "@/lib/dates/utc";
import type { ValidatedBucketForm } from "@/lib/validation/budget-bucket";
import type { BudgetPlan, PlanBucket } from "@/types/finance";
import {
  BucketNameTakenError,
  BucketNotFoundError,
  SupabaseBudgetsRepository,
  type BudgetsRepository,
} from "@/server/repositories/budgets-repository";
import {
  SupabaseGoalsRepository,
  type GoalsRepository,
} from "@/server/repositories/goals-repository";
import type { AppSupabaseClient } from "@/server/supabase-client";

/** A bucket and a goal that may not be linked (rules.md Savings and goals #10). */
export class BucketGoalFundingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BucketGoalFundingError";
  }
}

export class BucketNameConflictError extends Error {
  constructor(name: string) {
    super(`You already have an active bucket named "${name}".`);
    this.name = "BucketNameConflictError";
  }
}

export interface ArchiveBucketResult {
  /** The goal that lost its funding, if the bucket was funding one. */
  unlinkedGoalId: string | null;
}

/**
 * The monthly plan: reading it, and creating, editing, archiving, and
 * restoring buckets. Which goal a bucket funds is changed from the goal's
 * side (GoalsService.saveGoal); this service only refuses a bucket edit that
 * would break an existing link.
 */
export class BudgetsService {
  constructor(
    private readonly budgets: BudgetsRepository,
    private readonly goals: GoalsRepository,
  ) {}

  static withSupabaseClient(client: AppSupabaseClient): BudgetsService {
    return new BudgetsService(
      new SupabaseBudgetsRepository(client),
      new SupabaseGoalsRepository(client),
    );
  }

  /**
   * The user's plan for the month containing `asOfDate`: every active bucket
   * with its effective amount and the goal it funds, plus archived buckets.
   * Opens the month from the recurring plan on first read. Pass today's date.
   */
  async listPlan(userId: string, asOfDate: string): Promise<BudgetPlan> {
    const period = await this.budgets.ensureMonthlyPeriod(userId, asOfDate);

    const [buckets, overrides, archived] = await Promise.all([
      this.budgets.listActiveBuckets(userId),
      this.budgets.listPeriodTargetOverrides(userId, period.id),
      this.budgets.listArchivedBuckets(userId),
    ]);

    const fundedGoalIds = [
      ...new Set(buckets.flatMap((bucket) => bucket.fundedGoalId ?? [])),
    ];
    const goals = await Promise.all(
      fundedGoalIds.map((goalId) => this.goals.getGoal(userId, goalId)),
    );
    const goalNameById = new Map(
      goals.flatMap((goal) => (goal ? [[goal.id, goal.name] as const] : [])),
    );
    const overrideByBucket = new Map(
      overrides.map((row) => [row.bucketId, row]),
    );

    const planBuckets = buckets.map((bucket): PlanBucket => {
      const override = overrideByBucket.get(bucket.id);
      const effective = resolveEffectiveTarget(
        override
          ? { plannedCents: override.plannedCents, capType: override.capType }
          : null,
        {
          defaultMonthlyTargetCents: bucket.defaultMonthlyTargetCents,
          defaultCapType: bucket.defaultCapType,
        },
      );
      const goalName = bucket.fundedGoalId
        ? goalNameById.get(bucket.fundedGoalId)
        : undefined;

      return {
        id: bucket.id,
        name: bucket.name,
        bucketType: bucket.bucketType,
        plannedCents: effective.plannedCents,
        capType: effective.capType,
        fundedGoal:
          bucket.fundedGoalId && goalName !== undefined
            ? { id: bucket.fundedGoalId, name: goalName }
            : null,
      };
    });

    return {
      monthStartsOn: period.startsOn,
      buckets: planBuckets,
      totalPlannedCents: planBuckets.reduce(
        (sum, bucket) => sum + bucket.plannedCents,
        0n,
      ),
      archived: archived.flatMap((bucket) =>
        bucket.archivedAt
          ? [
              {
                id: bucket.id,
                name: bucket.name,
                bucketType: bucket.bucketType,
                archivedAt: bucket.archivedAt,
              },
            ]
          : [],
      ),
    };
  }

  /**
   * Creates a bucket or edits one — name, type, monthly amount, and limit in
   * a single save. The amount applies to the month containing `asOfDate` and
   * to every later month; earlier months keep what they were planned with.
   *
   * Changing the type of a bucket that funds a goal is rejected when the new
   * type could no longer fund it. The funding link itself is not edited here.
   */
  async saveBucket(
    userId: string,
    input: ValidatedBucketForm,
    asOfDate: string,
  ): Promise<string> {
    if (input.id !== null) {
      const existing = await this.budgets.getBucket(userId, input.id);
      if (!existing || existing.archivedAt !== null) {
        throw new BucketNotFoundError();
      }
      if (existing.fundedGoalId) {
        const goal = await this.goals.getGoal(userId, existing.fundedGoalId);
        const incompatible = goal
          ? bucketGoalCompatibilityError(input.bucketType, goal.goalType)
          : null;
        if (goal && incompatible) {
          throw new BucketGoalFundingError(
            `"${existing.name}" funds the goal "${goal.name}". ${incompatible} Change the goal's funding first.`,
          );
        }
      }
    }

    const sameName = await this.budgets.findActiveBucketByName(
      userId,
      input.name,
    );
    if (sameName && sameName.id !== input.id) {
      throw new BucketNameConflictError(input.name);
    }

    const asOf = parseUtcDate(asOfDate);
    try {
      return await this.budgets.saveBucket(
        {
          id: input.id,
          name: input.name,
          bucketType: input.bucketType,
          monthlyTargetCents: input.monthlyTarget,
          capType: input.capType,
        },
        { year: asOf.getUTCFullYear(), month: asOf.getUTCMonth() + 1 },
      );
    } catch (error) {
      // A concurrent save can take the name between the check and the write.
      if (error instanceof BucketNameTakenError) {
        throw new BucketNameConflictError(input.name);
      }
      throw error;
    }
  }

  /**
   * Archives a bucket. Its goal link is cleared and the goal is left active —
   * archiving removes the funding, not the intention.
   */
  async archiveBucket(
    userId: string,
    bucketId: string,
  ): Promise<ArchiveBucketResult> {
    const existing = await this.budgets.getBucket(userId, bucketId);
    if (!existing || existing.archivedAt !== null) {
      throw new BucketNotFoundError();
    }
    const unlinkedGoalId = await this.budgets.setBucketArchived(bucketId, true);
    return { unlinkedGoalId };
  }

  /** Restores an archived bucket. Any earlier goal link is not restored. */
  async restoreBucket(userId: string, bucketId: string): Promise<void> {
    const existing = await this.budgets.getBucket(userId, bucketId);
    if (!existing || existing.archivedAt === null) {
      throw new BucketNotFoundError();
    }
    const sameName = await this.budgets.findActiveBucketByName(
      userId,
      existing.name,
    );
    if (sameName) {
      throw new BucketNameConflictError(existing.name);
    }
    try {
      await this.budgets.setBucketArchived(bucketId, false);
    } catch (error) {
      if (error instanceof BucketNameTakenError) {
        throw new BucketNameConflictError(existing.name);
      }
      throw error;
    }
  }
}
