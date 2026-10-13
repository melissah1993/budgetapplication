import { describe, expect, it } from "vitest";
import { interpretStoredGoalAmounts } from "@/domain/goals/goal-amounts";
import {
  BucketGoalFundingError,
  BucketNameConflictError,
  BudgetsService,
} from "@/server/services/budgets-service";
import {
  BucketNameTakenError,
  BucketNotFoundError,
  type BudgetBucketRecord,
  type BudgetBucketSave,
  type BudgetBucketWrite,
  type BudgetsRepository,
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
const NEW_BUCKET_ID = "66666666-6666-6666-6666-666666666666";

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
  async listArchivedBuckets(): Promise<BudgetBucketRecord[]> {
    return this.buckets.filter((bucket) => bucket.archivedAt !== null);
  }

  saves: Array<{
    input: BudgetBucketSave;
    period: { year: number; month: number };
  }> = [];
  /** Set to make the next save fail the way a lost name race would. */
  failNextSaveWithNameTaken = false;

  async saveBucket(
    input: BudgetBucketSave,
    period: { year: number; month: number },
  ): Promise<string> {
    if (this.failNextSaveWithNameTaken) {
      this.failNextSaveWithNameTaken = false;
      throw new BucketNameTakenError();
    }
    this.saves.push({ input, period });
    const id = input.id ?? NEW_BUCKET_ID;
    const existing = this.buckets.find((bucket) => bucket.id === id);
    if (existing) {
      existing.name = input.name;
      existing.bucketType = input.bucketType;
      existing.defaultMonthlyTargetCents = input.monthlyTargetCents;
      existing.defaultCapType = input.capType;
    } else {
      this.buckets.push(
        storedBucket({
          id,
          name: input.name,
          bucketType: input.bucketType,
          defaultMonthlyTargetCents: input.monthlyTargetCents,
          defaultCapType: input.capType,
        }),
      );
    }
    return id;
  }

  archiveCalls: Array<{ bucketId: string; archived: boolean }> = [];

  async setBucketArchived(
    bucketId: string,
    archived: boolean,
  ): Promise<string | null> {
    this.archiveCalls.push({ bucketId, archived });
    const bucket = this.buckets.find((row) => row.id === bucketId);
    if (!bucket) throw new BucketNotFoundError();
    const unlinked = archived ? bucket.fundedGoalId : null;
    bucket.archivedAt = archived ? "2026-09-20T00:00:00.000Z" : null;
    if (archived) bucket.fundedGoalId = null;
    return unlinked;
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

describe("BudgetsService.listPlan", () => {
  it("lists active buckets with their effective amount and funded goal", async () => {
    const { budgets, service: budgetsService } = service("travel");
    budgets.buckets = [
      storedBucket({
        id: BUCKET_ID,
        name: "Travel",
        bucketType: "savings",
        fundedGoalId: GOAL_ID,
        defaultMonthlyTargetCents: 20_000n,
        defaultCapType: "soft",
      }),
      storedBucket({
        id: NEW_BUCKET_ID,
        name: "Housing",
        bucketType: "essential",
        defaultMonthlyTargetCents: 120_000n,
      }),
    ];
    // An explicit zero for this month must win over the default.
    budgets.periodOverrides = [
      { bucketId: NEW_BUCKET_ID, plannedCents: 0n, capType: "hard" },
    ];

    const plan = await budgetsService.listPlan(USER, "2026-09-15");

    expect(plan.monthStartsOn).toBe("2026-09-01");
    expect(plan.buckets).toEqual([
      {
        id: BUCKET_ID,
        name: "Travel",
        bucketType: "savings",
        plannedCents: 20_000n,
        capType: "soft",
        fundedGoal: { id: GOAL_ID, name: "Test goal" },
      },
      {
        id: NEW_BUCKET_ID,
        name: "Housing",
        bucketType: "essential",
        plannedCents: 0n,
        capType: "hard",
        fundedGoal: null,
      },
    ]);
    expect(plan.totalPlannedCents).toBe(20_000n);
  });

  it("opens the month once and keeps archived buckets out of the plan", async () => {
    const { budgets, service: budgetsService } = service(null);
    budgets.buckets = [
      storedBucket({
        id: BUCKET_ID,
        name: "Old hobby",
        bucketType: "discretionary",
        defaultMonthlyTargetCents: 5_000n,
        archivedAt: "2026-08-01T00:00:00.000Z",
      }),
    ];

    const plan = await budgetsService.listPlan(USER, "2026-09-15");
    await budgetsService.listPlan(USER, "2026-09-15");

    expect(budgets.periodInserts).toBe(1);
    expect(plan.buckets).toEqual([]);
    expect(plan.totalPlannedCents).toBe(0n);
    expect(plan.archived).toEqual([
      {
        id: BUCKET_ID,
        name: "Old hobby",
        bucketType: "discretionary",
        archivedAt: "2026-08-01T00:00:00.000Z",
      },
    ]);
  });
});

describe("BudgetsService.saveBucket", () => {
  const form = {
    id: null,
    name: "Dining",
    bucketType: "discretionary" as const,
    monthlyTarget: 30_000n,
    capType: "soft" as const,
  };

  it("creates a bucket and its monthly amount in a single write", async () => {
    const { budgets, service: budgetsService } = service(null);

    const id = await budgetsService.saveBucket(USER, form, "2026-09-15");

    expect(id).toBe(NEW_BUCKET_ID);
    expect(budgets.saves).toEqual([
      {
        input: {
          id: null,
          name: "Dining",
          bucketType: "discretionary",
          monthlyTargetCents: 30_000n,
          capType: "soft",
        },
        period: { year: 2026, month: 9 },
      },
    ]);
  });

  it("edits the same bucket rather than creating another", async () => {
    const { budgets, service: budgetsService } = service(null);
    budgets.buckets = [
      storedBucket({
        id: BUCKET_ID,
        name: "Dining",
        bucketType: "discretionary",
        defaultMonthlyTargetCents: 30_000n,
      }),
    ];

    await budgetsService.saveBucket(
      USER,
      { ...form, id: BUCKET_ID, name: "Dining out", monthlyTarget: 35_000n },
      "2026-09-15",
    );

    expect(budgets.buckets).toHaveLength(1);
    expect(budgets.buckets[0]).toMatchObject({
      id: BUCKET_ID,
      name: "Dining out",
      defaultMonthlyTargetCents: 35_000n,
    });
  });

  it("lets a bucket keep its own name on edit", async () => {
    const { budgets, service: budgetsService } = service(null);
    budgets.buckets = [
      storedBucket({
        id: BUCKET_ID,
        name: "Dining",
        bucketType: "discretionary",
      }),
    ];

    await expect(
      budgetsService.saveBucket(USER, { ...form, id: BUCKET_ID }, "2026-09-15"),
    ).resolves.toBe(BUCKET_ID);
  });

  it("rejects a name another active bucket already uses", async () => {
    const { budgets, service: budgetsService } = service(null);
    budgets.buckets = [
      storedBucket({
        id: BUCKET_ID,
        name: "Dining",
        bucketType: "discretionary",
      }),
    ];

    await expect(
      budgetsService.saveBucket(USER, form, "2026-09-15"),
    ).rejects.toBeInstanceOf(BucketNameConflictError);
    expect(budgets.saves).toHaveLength(0);
  });

  it("allows a name that only an archived bucket uses", async () => {
    const { budgets, service: budgetsService } = service(null);
    budgets.buckets = [
      storedBucket({
        id: BUCKET_ID,
        name: "Dining",
        bucketType: "discretionary",
        archivedAt: "2026-08-01T00:00:00.000Z",
      }),
    ];

    await expect(
      budgetsService.saveBucket(USER, form, "2026-09-15"),
    ).resolves.toBe(NEW_BUCKET_ID);
  });

  it("reports a name lost to a concurrent save as a name conflict", async () => {
    const { budgets, service: budgetsService } = service(null);
    budgets.failNextSaveWithNameTaken = true;

    await expect(
      budgetsService.saveBucket(USER, form, "2026-09-15"),
    ).rejects.toBeInstanceOf(BucketNameConflictError);
  });

  it("rejects a type change that would leave a funded goal incompatible, naming the goal", async () => {
    const { budgets, service: budgetsService } = service("travel");
    budgets.buckets = [
      storedBucket({
        id: BUCKET_ID,
        name: "Travel",
        bucketType: "savings",
        fundedGoalId: GOAL_ID,
      }),
    ];

    const attempt = budgetsService.saveBucket(
      USER,
      { ...form, id: BUCKET_ID, name: "Travel", bucketType: "discretionary" },
      "2026-09-15",
    );

    await expect(attempt).rejects.toBeInstanceOf(BucketGoalFundingError);
    await expect(attempt).rejects.toThrow(/Test goal/);
    expect(budgets.saves).toHaveLength(0);
  });

  it("allows a type change that still suits the funded goal", async () => {
    const { budgets, service: budgetsService } = service("travel");
    budgets.buckets = [
      storedBucket({
        id: BUCKET_ID,
        name: "Travel",
        bucketType: "savings",
        fundedGoalId: GOAL_ID,
      }),
    ];

    await expect(
      budgetsService.saveBucket(
        USER,
        { ...form, id: BUCKET_ID, name: "Travel", bucketType: "goal" },
        "2026-09-15",
      ),
    ).resolves.toBe(BUCKET_ID);
  });

  it("refuses to edit an archived or missing bucket", async () => {
    const { budgets, service: budgetsService } = service(null);
    budgets.buckets = [
      storedBucket({
        id: BUCKET_ID,
        name: "Dining",
        bucketType: "discretionary",
        archivedAt: "2026-08-01T00:00:00.000Z",
      }),
    ];

    await expect(
      budgetsService.saveBucket(USER, { ...form, id: BUCKET_ID }, "2026-09-15"),
    ).rejects.toBeInstanceOf(BucketNotFoundError);
    await expect(
      budgetsService.saveBucket(
        USER,
        { ...form, id: NEW_BUCKET_ID },
        "2026-09-15",
      ),
    ).rejects.toBeInstanceOf(BucketNotFoundError);
  });

  it("applies the amount to the month containing the given date", async () => {
    const { budgets, service: budgetsService } = service(null);

    await budgetsService.saveBucket(USER, form, "2027-01-31");

    expect(budgets.saves[0]?.period).toEqual({ year: 2027, month: 1 });
  });
});

describe("BudgetsService archive and restore", () => {
  it("archives a funding bucket, clears the link, and reports the goal", async () => {
    const { budgets, service: budgetsService } = service("travel");
    budgets.buckets = [
      storedBucket({
        id: BUCKET_ID,
        name: "Travel",
        bucketType: "savings",
        fundedGoalId: GOAL_ID,
      }),
    ];

    const result = await budgetsService.archiveBucket(USER, BUCKET_ID);

    expect(result).toEqual({ unlinkedGoalId: GOAL_ID });
    expect(budgets.buckets[0]?.fundedGoalId).toBeNull();
    expect(budgets.buckets[0]?.archivedAt).not.toBeNull();
  });

  it("archives a bucket that funds nothing", async () => {
    const { budgets, service: budgetsService } = service(null);
    budgets.buckets = [
      storedBucket({
        id: BUCKET_ID,
        name: "Dining",
        bucketType: "discretionary",
      }),
    ];

    await expect(
      budgetsService.archiveBucket(USER, BUCKET_ID),
    ).resolves.toEqual({ unlinkedGoalId: null });
  });

  it("refuses to archive a bucket twice", async () => {
    const { budgets, service: budgetsService } = service(null);
    budgets.buckets = [
      storedBucket({
        id: BUCKET_ID,
        name: "Dining",
        bucketType: "discretionary",
        archivedAt: "2026-08-01T00:00:00.000Z",
      }),
    ];

    await expect(
      budgetsService.archiveBucket(USER, BUCKET_ID),
    ).rejects.toBeInstanceOf(BucketNotFoundError);
    expect(budgets.archiveCalls).toHaveLength(0);
  });

  it("restores an archived bucket without restoring its goal link", async () => {
    const { budgets, service: budgetsService } = service("travel");
    budgets.buckets = [
      storedBucket({
        id: BUCKET_ID,
        name: "Travel",
        bucketType: "savings",
        archivedAt: "2026-08-01T00:00:00.000Z",
      }),
    ];

    await budgetsService.restoreBucket(USER, BUCKET_ID);

    expect(budgets.buckets[0]?.archivedAt).toBeNull();
    expect(budgets.buckets[0]?.fundedGoalId).toBeNull();
  });

  it("refuses to restore a bucket whose name is now in use", async () => {
    const { budgets, service: budgetsService } = service(null);
    budgets.buckets = [
      storedBucket({
        id: BUCKET_ID,
        name: "Travel",
        bucketType: "savings",
        archivedAt: "2026-08-01T00:00:00.000Z",
      }),
      storedBucket({
        id: NEW_BUCKET_ID,
        name: "Travel",
        bucketType: "savings",
      }),
    ];

    await expect(
      budgetsService.restoreBucket(USER, BUCKET_ID),
    ).rejects.toBeInstanceOf(BucketNameConflictError);
    expect(budgets.archiveCalls).toHaveLength(0);
  });

  it("refuses to restore a bucket that is not archived", async () => {
    const { budgets, service: budgetsService } = service(null);
    budgets.buckets = [
      storedBucket({ id: BUCKET_ID, name: "Travel", bucketType: "savings" }),
    ];

    await expect(
      budgetsService.restoreBucket(USER, BUCKET_ID),
    ).rejects.toBeInstanceOf(BucketNotFoundError);
  });
});
