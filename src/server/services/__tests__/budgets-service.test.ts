import { describe, expect, it } from "vitest";
import {
  BucketGoalFundingError,
  BudgetsService,
} from "@/server/services/budgets-service";
import type {
  BudgetBucketRecord,
  BudgetBucketWrite,
  BudgetsRepository,
} from "@/server/repositories/budgets-repository";
import type {
  GoalFundingTarget,
  GoalsRepository,
} from "@/server/repositories/goals-repository";
import type {
  BucketType,
  GoalRecord,
  GoalType,
  SafeToSpendObligation,
} from "@/types/finance";

const USER = "11111111-1111-1111-1111-111111111111";
const GOAL_ID = "22222222-2222-2222-2222-222222222222";
const BUCKET_ID = "33333333-3333-3333-3333-333333333333";

function goalRecord(goalType: GoalType): GoalRecord {
  return {
    id: GOAL_ID,
    name: "Test goal",
    goalType,
    targetCents: 100_000n,
    currentCents: 0n,
    status: "active",
    priority: 1,
    targetDate: null,
  };
}

class FakeBudgetsRepository implements BudgetsRepository {
  buckets: BudgetBucketRecord[] = [];

  async getCurrentMonthlyPeriod() {
    return null;
  }
  async listTargetsForPeriod() {
    return [];
  }
  async listSpendEntriesForPeriod() {
    return [];
  }
  async getBucket(
    _userId: string,
    bucketId: string,
  ): Promise<BudgetBucketRecord | null> {
    return this.buckets.find((bucket) => bucket.id === bucketId) ?? null;
  }
  async listBucketsFundingGoal(
    _userId: string,
    goalId: string,
  ): Promise<BudgetBucketRecord[]> {
    return this.buckets.filter((bucket) => bucket.fundedGoalId === goalId);
  }
  async insertBuckets(
    _userId: string,
    rows: BudgetBucketWrite[],
  ): Promise<BudgetBucketRecord[]> {
    const created = rows.map((row, index) => ({
      id: index === 0 ? BUCKET_ID : `${BUCKET_ID.slice(0, -1)}${index}`,
      name: row.name,
      bucketType: row.bucketType,
      fundedGoalId: row.fundedGoalId,
    }));
    this.buckets.push(...created);
    return created;
  }
  async updateBucket(
    _userId: string,
    bucketId: string,
    patch: Partial<BudgetBucketWrite>,
  ): Promise<BudgetBucketRecord> {
    const bucket = this.buckets.find((row) => row.id === bucketId);
    if (!bucket) throw new Error("missing");
    if (patch.name !== undefined) bucket.name = patch.name;
    if (patch.bucketType !== undefined) bucket.bucketType = patch.bucketType;
    if (patch.fundedGoalId !== undefined)
      bucket.fundedGoalId = patch.fundedGoalId;
    return bucket;
  }
  async insertTargets(): Promise<void> {
    return;
  }
}

class FakeGoalsRepository implements GoalsRepository {
  constructor(private readonly goal: GoalRecord | null) {}

  async listActiveGoals(): Promise<GoalRecord[]> {
    return this.goal ? [this.goal] : [];
  }
  async getGoal(): Promise<GoalRecord | null> {
    return this.goal;
  }
  async listFundingTargetsForActivePeriod(): Promise<GoalFundingTarget[]> {
    return [];
  }
  async listRecurringFundingCommitments(): Promise<SafeToSpendObligation[]> {
    return [];
  }
}

function service(goalType: GoalType | null) {
  const budgets = new FakeBudgetsRepository();
  const goals = new FakeGoalsRepository(goalType ? goalRecord(goalType) : null);
  return { budgets, service: new BudgetsService(budgets, goals) };
}

describe("BudgetsService bucket-goal funding", () => {
  it("links a savings bucket to a savings-purpose goal", async () => {
    const { budgets, service: budgetsService } = service("emergency_fund");
    await budgetsService.createBucket(USER, {
      name: "Emergency savings",
      bucketType: "savings",
      fundedGoalId: GOAL_ID,
    });
    expect(budgets.buckets[0]?.fundedGoalId).toBe(GOAL_ID);
  });

  it("links a debt bucket to a debt-payoff goal", async () => {
    const { budgets, service: budgetsService } = service("debt_payoff");
    await budgetsService.createBucket(USER, {
      name: "Debt payoff",
      bucketType: "debt",
      fundedGoalId: GOAL_ID,
    });
    expect(budgets.buckets[0]?.fundedGoalId).toBe(GOAL_ID);
  });

  it("rejects essential and discretionary buckets linking to a goal", async () => {
    const { service: budgetsService } = service("emergency_fund");
    await expect(
      budgetsService.createBucket(USER, {
        name: "Groceries",
        bucketType: "essential",
        fundedGoalId: GOAL_ID,
      }),
    ).rejects.toBeInstanceOf(BucketGoalFundingError);
  });

  it("rejects a debt bucket linked to a savings-purpose goal", async () => {
    const { service: budgetsService } = service("travel");
    await expect(
      budgetsService.createBucket(USER, {
        name: "Debt",
        bucketType: "debt",
        fundedGoalId: GOAL_ID,
      }),
    ).rejects.toBeInstanceOf(BucketGoalFundingError);
  });

  it("rejects a savings bucket linked to a debt-payoff goal", async () => {
    const { service: budgetsService } = service("promo_payoff");
    await expect(
      budgetsService.createBucket(USER, {
        name: "Savings",
        bucketType: "savings",
        fundedGoalId: GOAL_ID,
      }),
    ).rejects.toBeInstanceOf(BucketGoalFundingError);
  });

  it("rejects a second bucket funding an already-funded goal", async () => {
    const { budgets, service: budgetsService } = service("emergency_fund");
    budgets.buckets = [
      {
        id: BUCKET_ID,
        name: "Emergency savings",
        bucketType: "savings",
        fundedGoalId: GOAL_ID,
      },
    ];

    await expect(
      budgetsService.createBucket(USER, {
        name: "Extra savings",
        bucketType: "savings",
        fundedGoalId: GOAL_ID,
      }),
    ).rejects.toBeInstanceOf(BucketGoalFundingError);
  });

  it("rejects two buckets in one batch claiming the same goal", async () => {
    const { service: budgetsService } = service("emergency_fund");
    await expect(
      budgetsService.createBuckets(USER, [
        {
          name: "Emergency savings",
          bucketType: "savings",
          fundedGoalId: GOAL_ID,
        },
        { name: "Extra savings", bucketType: "savings", fundedGoalId: GOAL_ID },
      ]),
    ).rejects.toBeInstanceOf(BucketGoalFundingError);
  });

  it("lets a bucket keep the goal it already funds on update", async () => {
    const { budgets, service: budgetsService } = service("emergency_fund");
    budgets.buckets = [
      {
        id: BUCKET_ID,
        name: "Savings",
        bucketType: "savings",
        fundedGoalId: GOAL_ID,
      },
    ];

    await budgetsService.updateBucket(USER, BUCKET_ID, { name: "Renamed" });
    expect(budgets.buckets[0]?.fundedGoalId).toBe(GOAL_ID);
  });

  it("allows clearing a funded_goal_id on update", async () => {
    const { budgets, service: budgetsService } = service("emergency_fund");
    budgets.buckets = [
      {
        id: BUCKET_ID,
        name: "Savings",
        bucketType: "savings",
        fundedGoalId: GOAL_ID,
      },
    ];
    await budgetsService.updateBucket(USER, BUCKET_ID, { fundedGoalId: null });
    expect(budgets.buckets[0]?.fundedGoalId).toBeNull();
  });

  it("re-validates when an existing funded bucket changes type", async () => {
    const { budgets, service: budgetsService } = service("emergency_fund");
    budgets.buckets = [
      {
        id: BUCKET_ID,
        name: "Savings",
        bucketType: "savings",
        fundedGoalId: GOAL_ID,
      },
    ];
    await expect(
      budgetsService.updateBucket(USER, BUCKET_ID, {
        bucketType: "essential" as BucketType,
      }),
    ).rejects.toBeInstanceOf(BucketGoalFundingError);
  });
});
