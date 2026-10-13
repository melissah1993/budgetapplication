import { describe, expect, it } from "vitest";
import { interpretStoredGoalAmounts } from "@/domain/goals/goal-amounts";
import {
  BucketGoalFundingError,
  BucketNameConflictError,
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

function storedBucket(
  override: Partial<BudgetBucketRecord> &
    Pick<BudgetBucketRecord, "id" | "name" | "bucketType">,
): BudgetBucketRecord {
  return {
    fundedGoalId: null,
    defaultMonthlyTargetCents: 0n,
    defaultCapType: "none",
    archivedAt: null,
    ...override,
  };
}

function goalRecord(goalType: GoalType): GoalRecord {
  return {
    id: GOAL_ID,
    name: "Test goal",
    goalType,
    amounts: interpretStoredGoalAmounts(goalType, {
      targetCents: 100_000n,
      currentCents: 0n,
    }),
    status: "active",
    priority: 1,
    targetDate: null,
  };
}

class FakeBudgetsRepository implements BudgetsRepository {
  buckets: BudgetBucketRecord[] = [];
  periodOverrides: Array<{
    bucketId: string;
    plannedCents: bigint;
    capType: "none" | "soft" | "hard";
  }> = [];
  period: { id: string; startsOn: string; endsOn: string } | null = null;
  periodInserts = 0;
  targetSnapshots: Array<{ bucketId: string; plannedCents: bigint }> = [];

  async getCurrentMonthlyPeriod() {
    return this.period;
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
      defaultMonthlyTargetCents: row.defaultMonthlyTargetCents ?? 0n,
      defaultCapType: row.defaultCapType ?? "none",
      archivedAt: null,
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
  async findActiveBucketByName(
    _userId: string,
    name: string,
  ): Promise<BudgetBucketRecord | null> {
    return (
      this.buckets.find(
        (bucket) => bucket.name === name && bucket.archivedAt === null,
      ) ?? null
    );
  }
  async listActiveBuckets(): Promise<BudgetBucketRecord[]> {
    return this.buckets.filter((bucket) => bucket.archivedAt === null);
  }
  async listPeriodTargetOverrides() {
    return this.periodOverrides;
  }
  async ensureMonthlyPeriod() {
    if (!this.period) {
      this.periodInserts += 1;
      this.period = {
        id: "55555555-5555-5555-5555-555555555555",
        startsOn: "2026-09-01",
        endsOn: "2026-09-30",
      };
      this.targetSnapshots = this.buckets
        .filter((bucket) => bucket.archivedAt === null)
        .map((bucket) => ({
          bucketId: bucket.id,
          plannedCents: bucket.defaultMonthlyTargetCents,
        }));
    }
    return this.period;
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
      storedBucket({
        id: BUCKET_ID,
        name: "Emergency savings",
        bucketType: "savings",
        fundedGoalId: GOAL_ID,
      }),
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
      storedBucket({
        id: BUCKET_ID,
        name: "Savings",
        bucketType: "savings",
        fundedGoalId: GOAL_ID,
      }),
    ];

    await budgetsService.updateBucket(USER, BUCKET_ID, { name: "Renamed" });
    expect(budgets.buckets[0]?.fundedGoalId).toBe(GOAL_ID);
  });

  it("allows clearing a funded_goal_id on update", async () => {
    const { budgets, service: budgetsService } = service("emergency_fund");
    budgets.buckets = [
      storedBucket({
        id: BUCKET_ID,
        name: "Savings",
        bucketType: "savings",
        fundedGoalId: GOAL_ID,
      }),
    ];
    await budgetsService.updateBucket(USER, BUCKET_ID, { fundedGoalId: null });
    expect(budgets.buckets[0]?.fundedGoalId).toBeNull();
  });

  it("re-validates when an existing funded bucket changes type", async () => {
    const { budgets, service: budgetsService } = service("emergency_fund");
    budgets.buckets = [
      storedBucket({
        id: BUCKET_ID,
        name: "Savings",
        bucketType: "savings",
        fundedGoalId: GOAL_ID,
      }),
    ];
    await expect(
      budgetsService.updateBucket(USER, BUCKET_ID, {
        bucketType: "essential" as BucketType,
      }),
    ).rejects.toBeInstanceOf(BucketGoalFundingError);
  });
});

describe("BudgetsService plan defaults", () => {
  it("resolves a bucket with no period target row to its default, not zero", async () => {
    const { budgets, service: budgetsService } = service(null);
    budgets.buckets = [
      storedBucket({
        id: BUCKET_ID,
        name: "Savings",
        bucketType: "savings",
        defaultMonthlyTargetCents: 50_000n,
        defaultCapType: "soft",
      }),
    ];

    const [target] = await budgetsService.listEffectiveTargets(USER, null);
    expect(target?.plannedCents).toBe(50_000n);
    expect(target?.capType).toBe("soft");
  });

  it("resolves an explicit planned_cents of 0 to zero, not the bucket default", async () => {
    const { budgets, service: budgetsService } = service(null);
    budgets.buckets = [
      storedBucket({
        id: BUCKET_ID,
        name: "Savings",
        bucketType: "savings",
        defaultMonthlyTargetCents: 50_000n,
        defaultCapType: "soft",
      }),
    ];
    budgets.periodOverrides = [
      { bucketId: BUCKET_ID, plannedCents: 0n, capType: "none" },
    ];

    const [target] = await budgetsService.listEffectiveTargets(
      USER,
      "period-1",
    );
    expect(target?.plannedCents).toBe(0n);
    expect(target?.capType).toBe("none");
  });

  it("creates the monthly period and target rows once on first read", async () => {
    const { budgets, service: budgetsService } = service(null);
    budgets.buckets = [
      storedBucket({
        id: BUCKET_ID,
        name: "Housing",
        bucketType: "essential",
        defaultMonthlyTargetCents: 120_000n,
      }),
    ];

    const first = await budgetsService.ensureMonthlyPeriod(USER, "2026-09-15");
    const second = await budgetsService.ensureMonthlyPeriod(USER, "2026-09-15");

    expect(first.id).toBe(second.id);
    expect(budgets.periodInserts).toBe(1);
    expect(budgets.targetSnapshots).toEqual([
      { bucketId: BUCKET_ID, plannedCents: 120_000n },
    ]);
  });

  it("rejects a second active bucket with the same name", async () => {
    const { budgets, service: budgetsService } = service(null);
    budgets.buckets = [
      storedBucket({
        id: BUCKET_ID,
        name: "Travel",
        bucketType: "discretionary",
      }),
    ];

    await expect(
      budgetsService.createBucket(USER, {
        name: "Travel",
        bucketType: "discretionary",
        fundedGoalId: null,
      }),
    ).rejects.toBeInstanceOf(BucketNameConflictError);
  });
});
