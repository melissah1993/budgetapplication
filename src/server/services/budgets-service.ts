import { z } from "zod";
import { bucketGoalCompatibilityError } from "@/domain/goals/bucket-goal-compatibility";
import type { BucketType } from "@/types/finance";
import {
  SupabaseBudgetsRepository,
  type BudgetBucketRecord,
  type BudgetBucketTargetWrite,
  type BudgetBucketWrite,
  type BudgetsRepository,
} from "@/server/repositories/budgets-repository";
import {
  SupabaseGoalsRepository,
  type GoalsRepository,
} from "@/server/repositories/goals-repository";
import type { AppSupabaseClient } from "@/server/supabase-client";

export class BucketGoalFundingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BucketGoalFundingError";
  }
}

const bucketWriteSchema = z.object({
  name: z.string().trim().min(1).max(120),
  bucketType: z.enum(["essential", "discretionary", "debt", "savings", "goal"]),
  fundedGoalId: z.string().uuid().nullable(),
});

export type BucketWriteInput = z.infer<typeof bucketWriteSchema>;

/**
 * Bucket persistence with server-side funded_goal_id compatibility checks
 * (rules.md Savings #10). UI filters are not sufficient.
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

  async createBuckets(
    userId: string,
    inputs: BucketWriteInput[],
  ): Promise<BudgetBucketRecord[]> {
    const rows: BudgetBucketWrite[] = [];
    for (const input of inputs) {
      const parsed = bucketWriteSchema.parse(input);
      await this.assertFundedGoalCompatible(
        userId,
        parsed.bucketType,
        parsed.fundedGoalId,
      );
      rows.push(parsed);
    }
    return this.budgets.insertBuckets(userId, rows);
  }

  async createBucket(
    userId: string,
    input: BucketWriteInput,
  ): Promise<BudgetBucketRecord> {
    const [created] = await this.createBuckets(userId, [input]);
    if (!created) {
      throw new Error("Failed to create budget bucket.");
    }
    return created;
  }

  async updateBucket(
    userId: string,
    bucketId: string,
    input: Partial<BucketWriteInput>,
  ): Promise<BudgetBucketRecord> {
    const existing = await this.budgets.getBucket(userId, bucketId);
    if (!existing) {
      throw new BucketGoalFundingError("Bucket not found.");
    }

    const next: BucketWriteInput = bucketWriteSchema.parse({
      name: input.name ?? existing.name,
      bucketType: input.bucketType ?? existing.bucketType,
      fundedGoalId:
        input.fundedGoalId !== undefined
          ? input.fundedGoalId
          : existing.fundedGoalId,
    });

    await this.assertFundedGoalCompatible(
      userId,
      next.bucketType,
      next.fundedGoalId,
    );

    return this.budgets.updateBucket(userId, bucketId, next);
  }

  async createTargets(
    userId: string,
    periodId: string,
    rows: BudgetBucketTargetWrite[],
  ): Promise<void> {
    return this.budgets.insertTargets(userId, periodId, rows);
  }

  private async assertFundedGoalCompatible(
    userId: string,
    bucketType: BucketType,
    fundedGoalId: string | null,
  ): Promise<void> {
    if (!fundedGoalId) return;

    const goal = await this.goals.getGoal(userId, fundedGoalId);
    if (!goal) {
      throw new BucketGoalFundingError("Goal not found for this bucket link.");
    }

    const error = bucketGoalCompatibilityError(bucketType, goal.goalType);
    if (error) {
      throw new BucketGoalFundingError(error);
    }
  }
}
