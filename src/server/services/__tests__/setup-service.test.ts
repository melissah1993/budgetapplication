import { describe, expect, it } from "vitest";
import { persistSetupBuckets } from "@/server/services/setup-service";
import { BudgetsService } from "@/server/services/budgets-service";
import type {
  BudgetBucketRecord,
  BudgetBucketTargetWrite,
  BudgetBucketWrite,
  BudgetsRepository,
} from "@/server/repositories/budgets-repository";
import type {
  GoalFundingTarget,
  GoalsRepository,
} from "@/server/repositories/goals-repository";
import type { GoalRecord, SafeToSpendObligation } from "@/types/finance";

const USER = "11111111-1111-1111-1111-111111111111";
const PERIOD = "44444444-4444-4444-4444-444444444444";

class ReversingBudgetsRepository implements BudgetsRepository {
  inserted: BudgetBucketRecord[] = [];
  targets: BudgetBucketTargetWrite[] = [];

  async getCurrentMonthlyPeriod() {
    return null;
  }
  async listTargetsForPeriod() {
    return [];
  }
  async listSpendEntriesForPeriod() {
    return [];
  }
  async getBucket(): Promise<BudgetBucketRecord | null> {
    return null;
  }
  async listBucketsFundingGoal(): Promise<BudgetBucketRecord[]> {
    return [];
  }
  async insertBuckets(
    _userId: string,
    rows: BudgetBucketWrite[],
  ): Promise<BudgetBucketRecord[]> {
    const created = rows.map((row, index) => ({
      id: row.id ?? `generated-${index}`,
      name: row.name,
      bucketType: row.bucketType,
      fundedGoalId: row.fundedGoalId,
      defaultMonthlyTargetCents: row.defaultMonthlyTargetCents ?? 0n,
      defaultCapType: row.defaultCapType ?? "none",
      archivedAt: null,
    }));
    this.inserted = created;
    // Reproduce the RETURNING-reorder hazard: SQL may not echo VALUES order.
    return [...created].reverse();
  }
  async updateBucket(): Promise<BudgetBucketRecord> {
    throw new Error("unused");
  }
  async insertTargets(
    _userId: string,
    _periodId: string,
    rows: BudgetBucketTargetWrite[],
  ): Promise<void> {
    this.targets = rows;
  }
  async findActiveBucketByName() {
    return null;
  }
  async listActiveBuckets() {
    return [];
  }
  async listPeriodTargetOverrides() {
    return [];
  }
  async ensureMonthlyPeriod(): Promise<never> {
    throw new Error("unused");
  }
}

class EmptyGoalsRepository implements GoalsRepository {
  async listActiveGoals(): Promise<GoalRecord[]> {
    return [];
  }
  async getGoal(): Promise<GoalRecord | null> {
    return null;
  }
  async listFundingTargetsForActivePeriod(): Promise<GoalFundingTarget[]> {
    return [];
  }
  async listRecurringFundingCommitments(): Promise<SafeToSpendObligation[]> {
    return [];
  }
}

describe("persistSetupBuckets", () => {
  it("pairs targets by bucket id when insert returns rows reversed", async () => {
    const budgets = new ReversingBudgetsRepository();
    const service = new BudgetsService(budgets, new EmptyGoalsRepository());

    await persistSetupBuckets(
      service,
      USER,
      PERIOD,
      [
        {
          id: "client-housing",
          name: "Housing",
          monthlyTarget: 1200,
          type: "essential",
          limitMode: "hard",
        },
        {
          id: "client-dining",
          name: "Dining",
          monthlyTarget: 80,
          type: "discretionary",
          limitMode: "none",
        },
      ],
      new Map(),
    );

    const byId = new Map(budgets.targets.map((row) => [row.bucketId, row]));
    const housing = budgets.inserted.find((row) => row.name === "Housing");
    const dining = budgets.inserted.find((row) => row.name === "Dining");

    expect(housing).toBeDefined();
    expect(dining).toBeDefined();
    expect(byId.get(housing!.id)?.plannedCents).toBe(120_000n);
    expect(byId.get(housing!.id)?.capType).toBe("hard");
    expect(byId.get(dining!.id)?.plannedCents).toBe(8_000n);
    expect(byId.get(dining!.id)?.capType).toBe("none");
  });
});
