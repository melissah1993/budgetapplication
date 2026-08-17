import { describe, expect, it } from "vitest";
import { GoalsService } from "@/server/services/goals-service";
import { PaycheckAllocationsService } from "@/server/services/paycheck-allocations-service";
import { DebtsService } from "@/server/services/debts-service";
import type {
  BudgetBucketRecord,
  BudgetsRepository,
} from "@/server/repositories/budgets-repository";
import type {
  DebtRecord,
  DebtsRepository,
} from "@/server/repositories/debts-repository";
import type {
  GoalContributionInsert,
  GoalRecord,
  GoalsRepository,
  RealizedAllocationRecord,
} from "@/server/repositories/goals-repository";
import type {
  PaycheckAllocationRecord,
  PaychecksRepository,
} from "@/server/repositories/paychecks-repository";
import type { AprRatePoint, SafeToSpendObligation } from "@/types/finance";

const USER = "user-1";
const AS_OF = "2026-08-16";
const GOAL_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const BUCKET_ID = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const ALLOCATION_ID = "cccccccc-cccc-cccc-cccc-cccccccccccc";
const DEBT_ID = "dddddddd-dddd-dddd-dddd-dddddddddddd";

function savingsGoal(overrides: Partial<GoalRecord> = {}): GoalRecord {
  return {
    id: GOAL_ID,
    name: "Emergency fund",
    goalType: "emergency_fund",
    targetCents: 120_000n,
    currentCents: 20_000n,
    status: "active",
    priority: 1,
    targetDate: "2026-12-01",
    linkedDebtId: null,
    ...overrides,
  };
}

function savingsBucket(
  overrides: Partial<BudgetBucketRecord> = {},
): BudgetBucketRecord {
  return {
    id: BUCKET_ID,
    name: "Savings",
    bucketType: "savings",
    fundedGoalId: GOAL_ID,
    ...overrides,
  };
}

class MemoryGoalsRepository implements GoalsRepository {
  goals: GoalRecord[] = [];
  buckets: BudgetBucketRecord[] = [];
  allocations: RealizedAllocationRecord[] = [];
  contributions: Array<GoalContributionInsert & { id: string }> = [];
  incrementCalls = 0;

  async listActiveGoals() {
    return this.goals.filter((goal) => goal.status === "active");
  }
  async listCommittedContributions(): Promise<SafeToSpendObligation[]> {
    return [];
  }
  async getGoalById(_userId: string, goalId: string) {
    return this.goals.find((goal) => goal.id === goalId) ?? null;
  }
  async listFundingBucketsForGoals() {
    return this.buckets
      .filter((bucket) => bucket.fundedGoalId)
      .map((bucket) => ({
        id: bucket.id,
        name: bucket.name,
        bucketType: bucket.bucketType,
        fundedGoalId: bucket.fundedGoalId as string,
      }));
  }
  async listRealizedAllocationsForBuckets() {
    return this.allocations;
  }
  async findContributionBySourceAllocationId(
    _userId: string,
    allocationId: string,
  ) {
    const found = this.contributions.find(
      (row) => row.sourceAllocationId === allocationId,
    );
    return found ? { id: found.id } : null;
  }
  async insertGoalContribution(input: GoalContributionInsert) {
    const existing = this.contributions.find(
      (row) => row.sourceAllocationId === input.sourceAllocationId,
    );
    if (existing) {
      return { id: existing.id, inserted: false };
    }
    const row = { ...input, id: `contrib-${this.contributions.length + 1}` };
    this.contributions.push(row);
    return { id: row.id, inserted: true };
  }
  async incrementGoalCurrentCents(
    _userId: string,
    goalId: string,
    amountCents: bigint,
  ) {
    this.incrementCalls += 1;
    const goal = this.goals.find((item) => item.id === goalId);
    if (goal) goal.currentCents += amountCents;
  }
}

class MemoryBudgetsRepository implements BudgetsRepository {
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
  async getBucketById(_userId: string, bucketId: string) {
    return this.buckets.find((bucket) => bucket.id === bucketId) ?? null;
  }
  async setBucketFundedGoalId(
    _userId: string,
    bucketId: string,
    goalId: string | null,
  ) {
    const bucket = this.buckets.find((item) => item.id === bucketId);
    if (bucket) bucket.fundedGoalId = goalId;
  }
}

class MemoryDebtsRepository implements DebtsRepository {
  debts: DebtRecord[] = [];
  history = new Map<string, AprRatePoint[]>();
  aprWrites: Array<{
    debtId: string;
    aprBasisPoints: number;
    effectiveAt: string;
  }> = [];

  async listMinimumPaymentsDue() {
    return [];
  }
  async listDebtsByIds(_userId: string, debtIds: string[]) {
    return this.debts.filter((debt) => debtIds.includes(debt.id));
  }
  async listRateHistoryForDebts() {
    return this.history;
  }
  async applyAprChange(
    _userId: string,
    debtId: string,
    aprBasisPoints: number,
    effectiveAt: string,
  ) {
    const debt = this.debts.find((item) => item.id === debtId);
    if (!debt) throw new Error("Debt not found.");
    if (debt.aprBasisPoints === aprBasisPoints) {
      return { historyId: null };
    }
    debt.aprBasisPoints = aprBasisPoints;
    const points = this.history.get(debtId) ?? [];
    points.push({ aprBasisPoints, effectiveAt });
    this.history.set(debtId, points);
    this.aprWrites.push({ debtId, aprBasisPoints, effectiveAt });
    return { historyId: `hist-${this.aprWrites.length}` };
  }
}

class MemoryPaychecksRepository implements PaychecksRepository {
  allocation: PaycheckAllocationRecord | null = null;
  statusWrites: string[] = [];

  async getNextPaycheck() {
    return null;
  }
  async listCommittedAllocationsInHorizon() {
    return {
      savings: [],
      goals: [],
      extraDebt: [],
      confirmedIncomeCents: 0n,
    };
  }
  async getAllocationById() {
    return this.allocation;
  }
  async updateAllocationStatus(
    _userId: string,
    _allocationId: string,
    status: PaycheckAllocationRecord["status"],
  ) {
    this.statusWrites.push(status);
    if (this.allocation) this.allocation.status = status;
  }
  async getPaycheckExpectedOn() {
    return "2026-08-14";
  }
}

describe("GoalsService.setBucketFundedGoal", () => {
  it("rejects a savings bucket linked to a debt_payoff goal", async () => {
    const goals = new MemoryGoalsRepository();
    const budgets = new MemoryBudgetsRepository();
    goals.goals = [savingsGoal({ goalType: "debt_payoff" })];
    budgets.buckets = [savingsBucket({ fundedGoalId: null })];
    const service = new GoalsService(
      goals,
      budgets,
      new MemoryDebtsRepository(),
    );

    await expect(
      service.setBucketFundedGoal(USER, BUCKET_ID, GOAL_ID),
    ).rejects.toThrow(/savings bucket may only fund/i);
    expect(budgets.buckets[0]?.fundedGoalId).toBeNull();
  });

  it("rejects a debt bucket linked to an emergency_fund goal", async () => {
    const goals = new MemoryGoalsRepository();
    const budgets = new MemoryBudgetsRepository();
    goals.goals = [savingsGoal()];
    budgets.buckets = [
      savingsBucket({ bucketType: "debt", fundedGoalId: null }),
    ];
    const service = new GoalsService(
      goals,
      budgets,
      new MemoryDebtsRepository(),
    );

    await expect(
      service.setBucketFundedGoal(USER, BUCKET_ID, GOAL_ID),
    ).rejects.toThrow(/debt bucket may only fund/i);
  });

  it("allows a savings bucket to fund an emergency_fund goal", async () => {
    const goals = new MemoryGoalsRepository();
    const budgets = new MemoryBudgetsRepository();
    goals.goals = [savingsGoal()];
    budgets.buckets = [savingsBucket({ fundedGoalId: null })];
    const service = new GoalsService(
      goals,
      budgets,
      new MemoryDebtsRepository(),
    );

    await service.setBucketFundedGoal(USER, BUCKET_ID, GOAL_ID);
    expect(budgets.buckets[0]?.fundedGoalId).toBe(GOAL_ID);
  });
});

describe("GoalsService.listActive", () => {
  it("composes a derived trajectory from realized bucket allocations", async () => {
    const goals = new MemoryGoalsRepository();
    const budgets = new MemoryBudgetsRepository();
    goals.goals = [savingsGoal()];
    goals.buckets = [savingsBucket()];
    goals.allocations = [
      {
        id: ALLOCATION_ID,
        bucketId: BUCKET_ID,
        amountCents: 20_000n,
        paycheckExpectedOn: "2026-08-14",
      },
    ];
    const service = new GoalsService(
      goals,
      budgets,
      new MemoryDebtsRepository(),
    );

    const [goal] = await service.listActive(USER, AS_OF);
    expect(goal?.trajectory.category).toBe("ahead");
    expect(goal?.trajectory.gapToTargetCents).toBe(100_000n);
    expect(goal?.trajectory.inputs.fundingRateCentsPerPeriod).toBe(20_000n);
    expect(goal?.trajectory.assumptions.length).toBeGreaterThan(0);
  });
});

describe("PaycheckAllocationsService.updateStatus", () => {
  function buildService() {
    const goals = new MemoryGoalsRepository();
    const budgets = new MemoryBudgetsRepository();
    const paychecks = new MemoryPaychecksRepository();
    goals.goals = [savingsGoal()];
    budgets.buckets = [savingsBucket()];
    paychecks.allocation = {
      id: ALLOCATION_ID,
      paycheckId: "paycheck-1",
      bucketId: BUCKET_ID,
      goalId: null,
      amountCents: 15_000n,
      status: "planned",
      label: "Savings transfer",
    };
    return {
      goals,
      service: new PaycheckAllocationsService(paychecks, budgets, goals),
    };
  }

  it("writes one goal_contributions row when an allocation becomes realized", async () => {
    const { goals, service } = buildService();

    const first = await service.updateStatus(
      USER,
      ALLOCATION_ID,
      "reserved",
      AS_OF,
    );
    const retry = await service.updateStatus(
      USER,
      ALLOCATION_ID,
      "reserved",
      AS_OF,
    );
    const laterStatus = await service.updateStatus(
      USER,
      ALLOCATION_ID,
      "reconciled",
      AS_OF,
    );

    expect(first.contributionId).toBe("contrib-1");
    expect(retry.contributionId).toBe("contrib-1");
    expect(laterStatus.contributionId).toBe("contrib-1");
    expect(goals.contributions).toHaveLength(1);
    expect(goals.contributions[0]?.sourceAllocationId).toBe(ALLOCATION_ID);
    expect(goals.contributions[0]?.amountCents).toBe(15_000n);
    expect(goals.incrementCalls).toBe(1);
    expect(goals.goals[0]?.currentCents).toBe(35_000n);
  });

  it("does not write a contribution for a planned allocation", async () => {
    const { goals, service } = buildService();

    const result = await service.updateStatus(
      USER,
      ALLOCATION_ID,
      "planned",
      AS_OF,
    );

    expect(result.contributionId).toBeNull();
    expect(goals.contributions).toHaveLength(0);
  });
});

describe("DebtsService.setApr", () => {
  it("records debt_rate_history when the APR changes", async () => {
    const debts = new MemoryDebtsRepository();
    debts.debts = [
      {
        id: DEBT_ID,
        name: "Card",
        balanceCents: 100_000n,
        aprBasisPoints: 1999,
      },
    ];
    const service = new DebtsService(debts);

    const changed = await service.setApr(
      USER,
      DEBT_ID,
      2499,
      "2026-08-16T12:00:00.000Z",
    );
    const same = await service.setApr(
      USER,
      DEBT_ID,
      2499,
      "2026-08-16T13:00:00.000Z",
    );

    expect(changed.historyId).toBe("hist-1");
    expect(same.historyId).toBeNull();
    expect(debts.aprWrites).toHaveLength(1);
    expect(debts.history.get(DEBT_ID)?.[0]?.aprBasisPoints).toBe(2499);
  });
});
