import { REALIZED_ALLOCATION_STATUSES } from "@/types/finance";
import type { AllocationStatus } from "@/types/finance";
import {
  SupabaseBudgetsRepository,
  type BudgetsRepository,
} from "@/server/repositories/budgets-repository";
import {
  SupabaseGoalsRepository,
  type GoalsRepository,
} from "@/server/repositories/goals-repository";
import {
  SupabasePaychecksRepository,
  type PaychecksRepository,
} from "@/server/repositories/paychecks-repository";
import type { AppSupabaseClient } from "@/server/supabase-client";

const realized = new Set<string>(REALIZED_ALLOCATION_STATUSES);

export class PaycheckAllocationsService {
  constructor(
    private readonly paychecks: PaychecksRepository,
    private readonly budgets: BudgetsRepository,
    private readonly goals: GoalsRepository,
  ) {}

  static withSupabaseClient(
    client: AppSupabaseClient,
  ): PaycheckAllocationsService {
    return new PaycheckAllocationsService(
      new SupabasePaychecksRepository(client),
      new SupabaseBudgetsRepository(client),
      new SupabaseGoalsRepository(client),
    );
  }

  /**
   * Updates allocation status. When the allocation targets a bucket with
   * funded_goal_id and the status is realized, writes exactly one
   * goal_contributions row keyed by source_allocation_id.
   */
  async updateStatus(
    userId: string,
    allocationId: string,
    status: AllocationStatus,
    asOfDate: string,
  ): Promise<{ contributionId: string | null }> {
    const allocation = await this.paychecks.getAllocationById(
      userId,
      allocationId,
    );
    if (!allocation) {
      throw new Error("Paycheck allocation not found.");
    }

    await this.paychecks.updateAllocationStatus(userId, allocationId, status);

    if (!realized.has(status) || !allocation.bucketId) {
      return { contributionId: null };
    }

    return this.recordBucketGoalContribution(
      userId,
      {
        id: allocation.id,
        bucketId: allocation.bucketId,
        amountCents: allocation.amountCents,
        paycheckId: allocation.paycheckId,
      },
      asOfDate,
    );
  }

  private async recordBucketGoalContribution(
    userId: string,
    allocation: {
      id: string;
      bucketId: string;
      amountCents: bigint;
      paycheckId: string;
    },
    asOfDate: string,
  ): Promise<{ contributionId: string | null }> {
    const bucket = await this.budgets.getBucketById(
      userId,
      allocation.bucketId,
    );
    if (!bucket?.fundedGoalId) {
      return { contributionId: null };
    }

    const expectedOn = await this.paychecks.getPaycheckExpectedOn(
      userId,
      allocation.paycheckId,
    );
    const result = await this.goals.insertGoalContribution({
      userId,
      goalId: bucket.fundedGoalId,
      amountCents: allocation.amountCents,
      contributedOn: expectedOn ?? asOfDate,
      sourceAllocationId: allocation.id,
    });

    if (result.inserted) {
      await this.goals.incrementGoalCurrentCents(
        userId,
        bucket.fundedGoalId,
        allocation.amountCents,
      );
    }

    return { contributionId: result.id };
  }
}
