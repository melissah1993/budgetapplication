import { describe, expect, it } from "vitest";
import {
  DEBT_PURPOSE_GOAL_TYPES,
  SAVINGS_PURPOSE_GOAL_TYPES,
} from "@/domain/goals/bucket-goal-compatibility";
import { resolveEffectiveTarget } from "@/domain/budgets/resolve-effective-target";
import { goalFormSchema } from "@/lib/validation/goal";
import type {
  BudgetBucketRecord,
  BudgetsRepository,
} from "@/server/repositories/budgets-repository";
import {
  FundingBucketTakenError,
  GoalNotFoundError,
  type GoalFundingTarget,
  type GoalSave,
  type GoalsRepository,
} from "@/server/repositories/goals-repository";
import { BucketGoalFundingError } from "@/server/services/budgets-service";
import type { DebtRecord } from "@/server/repositories/debts-repository";
import { GoalRuleError, GoalsService } from "@/server/services/goals-service";
import type {
  BucketType,
  GoalRecord,
  GoalStatus,
  GoalType,
  SafeToSpendObligation,
} from "@/types/finance";

const USER = "11111111-1111-1111-1111-111111111111";
const SAVINGS_GOAL_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const DEBT_GOAL_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const OTHER_GOAL_ID = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
const BUCKET_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const NEW_GOAL_ID = "ffffffff-ffff-4fff-8fff-ffffffffffff";

/** Synthetic goals; amounts are illustrative only. */
const SAVINGS_GOAL: GoalRecord = {
  id: SAVINGS_GOAL_ID,
  name: "Emergency Fund",
  goalType: "emergency_fund",
  amounts: { kind: "savings", targetCents: 100_000n, fundedCents: 20_000n },
  status: "active",
  priority: 1,
  targetDate: "2027-01-01",
};

const DEBT_GOAL: GoalRecord = {
  id: DEBT_GOAL_ID,
  name: "Pay off card",
  goalType: "debt_payoff",
  amounts: {
    kind: "debt",
    startingBalanceCents: 340_000n,
    paidDownCents: 50_000n,
  },
  status: "active",
  priority: 1,
  targetDate: "2026-12-01",
};

function fundingTarget(
  goalId: string,
  overrides: Partial<GoalFundingTarget> = {},
): GoalFundingTarget {
  return {
    bucketId: BUCKET_ID,
    bucketName: "Savings",
    bucketType: "savings",
    fundedGoalId: goalId,
    targetId: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
    plannedCents: 20_000n,
    ...overrides,
  };
}

function bucket(
  overrides: Partial<BudgetBucketRecord> = {},
): BudgetBucketRecord {
  return {
    id: BUCKET_ID,
    name: "Savings",
    bucketType: "savings",
    fundedGoalId: null,
    defaultMonthlyTargetCents: 20_000n,
    defaultCapType: "none",
    archivedAt: null,
    ...overrides,
  };
}

class FakeGoalsRepository implements GoalsRepository {
  saves: GoalSave[] = [];
  statusChanges: Array<{ goalId: string; status: GoalStatus }> = [];
  /** Set to make the next save fail the way a lost bucket race would. */
  failNextSaveWithBucketTaken = false;
  releasedBucketId: string | null = null;

  constructor(
    readonly goals: GoalRecord[],
    private readonly funding: GoalFundingTarget[] = [],
  ) {}

  async listActiveGoals(): Promise<GoalRecord[]> {
    return this.goals.filter((goal) => goal.status === "active");
  }
  async listGoals(): Promise<GoalRecord[]> {
    return this.goals;
  }
  async getGoal(_userId: string, goalId: string): Promise<GoalRecord | null> {
    return this.goals.find((goal) => goal.id === goalId) ?? null;
  }
  async listFundingTargetsForActivePeriod(): Promise<GoalFundingTarget[]> {
    return this.funding;
  }
  async listRecurringFundingCommitments(): Promise<SafeToSpendObligation[]> {
    return [];
  }
  async saveGoal(input: GoalSave): Promise<string> {
    if (this.failNextSaveWithBucketTaken) {
      this.failNextSaveWithBucketTaken = false;
      throw new FundingBucketTakenError();
    }
    this.saves.push(input);
    return input.id ?? NEW_GOAL_ID;
  }
  async setGoalStatus(
    goalId: string,
    status: GoalStatus,
  ): Promise<string | null> {
    this.statusChanges.push({ goalId, status });
    return this.releasedBucketId;
  }
}

class FakeBudgetsRepository implements BudgetsRepository {
  constructor(private readonly buckets: BudgetBucketRecord[] = []) {}

  async getBucket(
    _userId: string,
    bucketId: string,
  ): Promise<BudgetBucketRecord | null> {
    return this.buckets.find((row) => row.id === bucketId) ?? null;
  }
  async getCurrentMonthlyPeriod() {
    return null;
  }
  async listTargetsForPeriod() {
    return [];
  }
  async listSpendEntriesForPeriod() {
    return [];
  }
  async findActiveBucketByName() {
    return null;
  }
  async listActiveBuckets(): Promise<BudgetBucketRecord[]> {
    return this.buckets;
  }
  async listPeriodTargetOverrides() {
    return [];
  }
  async ensureMonthlyPeriod(): Promise<never> {
    throw new Error("unused");
  }
  async listArchivedBuckets(): Promise<BudgetBucketRecord[]> {
    return [];
  }
  async saveBucket(): Promise<never> {
    throw new Error("unused");
  }
  async setBucketArchived(): Promise<never> {
    throw new Error("unused");
  }
}

function service(
  goals: GoalRecord[],
  funding: GoalFundingTarget[] = [],
  buckets: BudgetBucketRecord[] = [],
  debts: DebtRecord[] = [],
) {
  const goalsRepo = new FakeGoalsRepository(goals, funding);
  return {
    goalsRepo,
    service: new GoalsService(goalsRepo, new FakeBudgetsRepository(buckets), {
      listDebts: async () => debts,
    }),
  };
}

/** A validated form, as the server action would hand it to the service. */
function form(overrides: Record<string, unknown> = {}) {
  return goalFormSchema.parse({
    id: null,
    name: "Trip",
    goalType: "travel",
    goalAmount: "2000",
    progressAmount: "300",
    targetDate: "2027-06-01",
    priority: "medium",
    fundingBucketId: null,
    ...overrides,
  });
}

describe("GoalsService forecasts", () => {
  it("projects a funded savings goal linearly from its bucket's monthly amount", async () => {
    const { service: goals } = service(
      [SAVINGS_GOAL],
      [fundingTarget(SAVINGS_GOAL_ID)],
    );

    const [goal] = await goals.listActive(USER, "2026-08-22");

    expect(goal?.fundingBuckets).toEqual([
      {
        bucketId: BUCKET_ID,
        bucketName: "Savings",
        bucketType: "savings",
        recurringCommittedCents: 20_000n,
      },
    ]);
    expect(goal?.forecast).toMatchObject({
      status: "available",
      trajectory: {
        status: "on_track",
        projectedCompletionDate: "2026-12-22",
        monthsRemaining: 4,
      },
    });
  });

  it("gives an unlinked debt goal its paid amount but no forecast", async () => {
    const { service: goals } = service(
      [DEBT_GOAL],
      [
        fundingTarget(DEBT_GOAL_ID, {
          bucketName: "Debt Payoff",
          bucketType: "debt",
          plannedCents: 40_000n,
        }),
      ],
    );

    const [goal] = await goals.listActive(USER, "2026-08-22");

    expect(goal?.fundingBuckets[0]?.bucketName).toBe("Debt Payoff");
    expect(goal?.amounts).toEqual({
      kind: "debt",
      startingBalanceCents: 340_000n,
      paidDownCents: 50_000n,
    });
    expect(goal?.forecast).toEqual({
      status: "unavailable",
      reason: "debt_requires_rate_history",
    });
  });

  it("reads a linked debt's balance and projects from the bucket's monthly amount", async () => {
    const debtId = "99999999-9999-4999-8999-999999999999";
    const debt: DebtRecord = {
      id: debtId,
      name: "Store card",
      debtType: "revolving",
      balanceCents: 240_000n,
      minimumPaymentCents: 7_500n,
      // Saved at 0% before the 19.99% rate took effect. At 0% the same
      // bucket would pay it off in 10 months, not 11.
      storedAprBasisPoints: 0,
      isActive: true,
      paidOn: null,
      accountId: null,
      rates: [
        { effectiveOn: "2026-01-01", aprBasisPoints: 0 },
        { effectiveOn: "2026-09-01", aprBasisPoints: 1999 },
      ],
    };
    const { service: goals } = service(
      [{ ...DEBT_GOAL, linkedDebtId: debtId }],
      [
        fundingTarget(DEBT_GOAL_ID, {
          bucketName: "Debt Payments",
          bucketType: "debt",
          plannedCents: 25_000n,
        }),
      ],
      [],
      [debt],
    );

    const [goal] = await goals.listActive(USER, "2026-10-22");

    expect(goal?.linkedDebt).toEqual({
      name: "Store card",
      balanceCents: 240_000n,
    });
    expect(
      goal?.amounts.kind === "debt" && goal.amounts.startingBalanceCents,
    ).toBe(340_000n);
    expect(goal?.forecast.status).toBe("available");
    if (goal?.forecast.status !== "available") return;
    expect(goal.forecast.trajectory.remainingCents).toBe(240_000n);
    expect(goal.forecast.trajectory.recurringCommittedCents).toBe(25_000n);
    expect(goal.forecast.trajectory.monthsRemaining).toBe(11);
    expect(goal.forecast.trajectory.projectedCompletionDate).not.toBeNull();
  });

  it("rejects a debt link that is not one of the user's debts", async () => {
    const { goalsRepo, service: goals } = service(
      [],
      [],
      [bucket({ bucketType: "debt", name: "Debt Payments" })],
      [],
    );
    await expect(
      goals.saveGoal(
        USER,
        form({
          goalType: "debt_payoff",
          goalAmount: "100",
          progressAmount: "0",
          targetDate: "",
          fundingBucketId: BUCKET_ID,
          linkedDebtId: "99999999-9999-4999-8999-999999999999",
        }),
      ),
    ).rejects.toBeInstanceOf(GoalRuleError);
    expect(goalsRepo.saves).toHaveLength(0);
  });

  it("says a goal has no funding source instead of projecting from nothing", async () => {
    // No funding target for the goal: this is also what an archived bucket
    // looks like, because archived buckets are not funding targets.
    const { service: goals } = service([SAVINGS_GOAL], []);

    const [goal] = await goals.listActive(USER, "2026-08-22");

    expect(goal?.fundingBuckets).toEqual([]);
    expect(goal?.forecast).toEqual({
      status: "unavailable",
      reason: "no_funding_source",
    });
  });

  it("stays on track when the bucket has a default but no row for the month", async () => {
    const effective = resolveEffectiveTarget(null, {
      defaultMonthlyTargetCents: 20_000n,
      defaultCapType: "none",
    });
    const { service: goals } = service(
      [SAVINGS_GOAL],
      [
        fundingTarget(SAVINGS_GOAL_ID, {
          plannedCents: effective.plannedCents,
        }),
      ],
    );

    const [goal] = await goals.listActive(USER, "2026-09-01");

    expect(goal?.forecast).toMatchObject({
      status: "available",
      trajectory: { status: "on_track", recurringCommittedCents: 20_000n },
    });
  });

  it("does not show a paused goal as on track, though its bucket still funds it", async () => {
    const { service: goals } = service(
      [{ ...SAVINGS_GOAL, status: "paused" }],
      [fundingTarget(SAVINGS_GOAL_ID)],
    );

    const [goal] = await goals.listAll(USER, "2026-08-22");

    expect(goal?.fundingBuckets).toHaveLength(1);
    expect(goal?.forecast).toEqual({ status: "unavailable", reason: "paused" });
  });

  it.each(["completed", "cancelled"] as const)(
    "gives a %s goal no forecast",
    async (status) => {
      const { service: goals } = service([{ ...SAVINGS_GOAL, status }]);

      const [goal] = await goals.listAll(USER, "2026-08-22");

      expect(goal?.forecast).toEqual({
        status: "unavailable",
        reason: "not_active",
      });
    },
  );

  it("lists every status for the Goals tab but only active goals elsewhere", async () => {
    const { service: goals } = service([
      SAVINGS_GOAL,
      { ...DEBT_GOAL, status: "paused" },
      { ...SAVINGS_GOAL, id: OTHER_GOAL_ID, status: "cancelled" },
    ]);

    expect(await goals.listAll(USER, "2026-08-22")).toHaveLength(3);
    expect(await goals.listActive(USER, "2026-08-22")).toHaveLength(1);
  });
});

describe("GoalsService.saveGoal", () => {
  it("creates a savings goal with its target and funded amount", async () => {
    const { goalsRepo, service: goals } = service([]);

    const id = await goals.saveGoal(USER, form());

    expect(id).toBe(NEW_GOAL_ID);
    expect(goalsRepo.saves).toEqual([
      {
        id: null,
        name: "Trip",
        goalType: "travel",
        amounts: {
          kind: "savings",
          targetCents: 200_000n,
          fundedCents: 30_000n,
        },
        targetDate: "2027-06-01",
        priority: 2,
        fundingBucketId: null,
        linkedDebtId: null,
      },
    ]);
  });

  it("creates a debt goal as a starting balance, not a target", async () => {
    const { goalsRepo, service: goals } = service([]);

    await goals.saveGoal(
      USER,
      form({
        goalType: "debt_payoff",
        goalAmount: "3400",
        progressAmount: "0",
        targetDate: "",
        priority: "high",
      }),
    );

    expect(goalsRepo.saves[0]).toMatchObject({
      amounts: {
        kind: "debt",
        startingBalanceCents: 340_000n,
        paidDownCents: 0n,
      },
      targetDate: null,
      priority: 1,
    });
  });

  it("edits the same goal and never touches the bucket's amount", async () => {
    const funded = bucket({ fundedGoalId: SAVINGS_GOAL_ID });
    const { goalsRepo, service: goals } = service([SAVINGS_GOAL], [], [funded]);

    const id = await goals.saveGoal(
      USER,
      form({
        id: SAVINGS_GOAL_ID,
        name: "Emergency Fund",
        goalType: "emergency_fund",
        goalAmount: "5000",
        progressAmount: "200",
        fundingBucketId: BUCKET_ID,
      }),
    );

    expect(id).toBe(SAVINGS_GOAL_ID);
    expect(goalsRepo.saves).toHaveLength(1);
    expect(goalsRepo.saves[0]?.amounts).toEqual({
      kind: "savings",
      targetCents: 500_000n,
      fundedCents: 20_000n,
    });
    // The goal's target changed fivefold; the bucket is exactly as it was.
    expect(funded.defaultMonthlyTargetCents).toBe(20_000n);
  });

  it("links a goal to a free, compatible bucket", async () => {
    const { goalsRepo, service: goals } = service([], [], [bucket()]);

    await goals.saveGoal(USER, form({ fundingBucketId: BUCKET_ID }));

    expect(goalsRepo.saves[0]?.fundingBucketId).toBe(BUCKET_ID);
  });

  it("lets a goal keep the bucket that already funds it", async () => {
    const { goalsRepo, service: goals } = service(
      [SAVINGS_GOAL],
      [],
      [bucket({ fundedGoalId: SAVINGS_GOAL_ID })],
    );

    await goals.saveGoal(
      USER,
      form({
        id: SAVINGS_GOAL_ID,
        goalType: "emergency_fund",
        fundingBucketId: BUCKET_ID,
      }),
    );

    expect(goalsRepo.saves[0]?.fundingBucketId).toBe(BUCKET_ID);
  });

  it("unlinks when the form asks for no funding source", async () => {
    const { goalsRepo, service: goals } = service(
      [SAVINGS_GOAL],
      [],
      [bucket({ fundedGoalId: SAVINGS_GOAL_ID })],
    );

    await goals.saveGoal(
      USER,
      form({ id: SAVINGS_GOAL_ID, goalType: "emergency_fund" }),
    );

    expect(goalsRepo.saves[0]?.fundingBucketId).toBeNull();
  });

  it("rejects a bucket that already funds another goal, naming both", async () => {
    const other: GoalRecord = {
      ...SAVINGS_GOAL,
      id: OTHER_GOAL_ID,
      name: "House deposit",
    };
    const { goalsRepo, service: goals } = service(
      [other],
      [],
      [bucket({ fundedGoalId: OTHER_GOAL_ID })],
    );

    const attempt = goals.saveGoal(USER, form({ fundingBucketId: BUCKET_ID }));

    await expect(attempt).rejects.toBeInstanceOf(BucketGoalFundingError);
    await expect(attempt).rejects.toThrow(/Savings/);
    await expect(attempt).rejects.toThrow(/House deposit/);
    expect(goalsRepo.saves).toHaveLength(0);
  });

  const cases: Array<[BucketType, GoalType, boolean]> = [
    ...SAVINGS_PURPOSE_GOAL_TYPES.flatMap(
      (goalType): Array<[BucketType, GoalType, boolean]> => [
        ["savings", goalType, true],
        ["goal", goalType, true],
        ["debt", goalType, false],
        ["essential", goalType, false],
        ["discretionary", goalType, false],
      ],
    ),
    ...DEBT_PURPOSE_GOAL_TYPES.flatMap(
      (goalType): Array<[BucketType, GoalType, boolean]> => [
        ["debt", goalType, true],
        ["savings", goalType, false],
        ["goal", goalType, false],
        ["essential", goalType, false],
        ["discretionary", goalType, false],
      ],
    ),
  ];

  it.each(cases)(
    "a %s bucket funding a %s goal is allowed: %s",
    async (bucketType, goalType, allowed) => {
      const { goalsRepo, service: goals } = service(
        [],
        [],
        [bucket({ bucketType })],
      );

      const attempt = goals.saveGoal(
        USER,
        form({ goalType, fundingBucketId: BUCKET_ID }),
      );

      if (allowed) {
        await expect(attempt).resolves.toBe(NEW_GOAL_ID);
      } else {
        await expect(attempt).rejects.toBeInstanceOf(BucketGoalFundingError);
        expect(goalsRepo.saves).toHaveLength(0);
      }
    },
  );

  it("rejects a bucket that is archived or does not exist", async () => {
    const { service: archived } = service(
      [],
      [],
      [bucket({ archivedAt: "2026-08-01T00:00:00.000Z" })],
    );
    const { service: missing } = service([]);

    await expect(
      archived.saveGoal(USER, form({ fundingBucketId: BUCKET_ID })),
    ).rejects.toBeInstanceOf(BucketGoalFundingError);
    await expect(
      missing.saveGoal(USER, form({ fundingBucketId: BUCKET_ID })),
    ).rejects.toBeInstanceOf(BucketGoalFundingError);
  });

  it("reports a bucket lost to a concurrent save as a funding conflict", async () => {
    const { goalsRepo, service: goals } = service([], [], [bucket()]);
    goalsRepo.failNextSaveWithBucketTaken = true;

    await expect(
      goals.saveGoal(USER, form({ fundingBucketId: BUCKET_ID })),
    ).rejects.toBeInstanceOf(BucketGoalFundingError);
  });

  it("refuses to turn a savings goal into a debt goal, or the reverse", async () => {
    const { goalsRepo, service: goals } = service([SAVINGS_GOAL, DEBT_GOAL]);

    await expect(
      goals.saveGoal(
        USER,
        form({ id: SAVINGS_GOAL_ID, goalType: "debt_payoff" }),
      ),
    ).rejects.toBeInstanceOf(GoalRuleError);
    await expect(
      goals.saveGoal(USER, form({ id: DEBT_GOAL_ID, goalType: "travel" })),
    ).rejects.toBeInstanceOf(GoalRuleError);
    expect(goalsRepo.saves).toHaveLength(0);
  });

  it("allows a change of type within the same kind", async () => {
    const { goalsRepo, service: goals } = service([SAVINGS_GOAL]);

    await goals.saveGoal(
      USER,
      form({ id: SAVINGS_GOAL_ID, goalType: "future_purchase" }),
    );

    expect(goalsRepo.saves[0]?.goalType).toBe("future_purchase");
  });

  it.each(["completed", "cancelled"] as const)(
    "refuses to edit a %s goal",
    async (status) => {
      const { service: goals } = service([{ ...SAVINGS_GOAL, status }]);

      await expect(
        goals.saveGoal(
          USER,
          form({ id: SAVINGS_GOAL_ID, goalType: "emergency_fund" }),
        ),
      ).rejects.toBeInstanceOf(GoalNotFoundError);
    },
  );

  it("refuses to edit a goal that does not exist", async () => {
    const { service: goals } = service([]);

    await expect(
      goals.saveGoal(USER, form({ id: SAVINGS_GOAL_ID })),
    ).rejects.toBeInstanceOf(GoalNotFoundError);
  });
});

describe("GoalsService.setStatus", () => {
  it("reports the bucket released by completing a goal", async () => {
    const { goalsRepo, service: goals } = service([SAVINGS_GOAL]);
    goalsRepo.releasedBucketId = BUCKET_ID;

    const result = await goals.setStatus(USER, SAVINGS_GOAL_ID, "completed");

    expect(result).toEqual({ releasedBucketId: BUCKET_ID });
    expect(goalsRepo.statusChanges).toEqual([
      { goalId: SAVINGS_GOAL_ID, status: "completed" },
    ]);
  });

  it("releases nothing when pausing", async () => {
    const { service: goals } = service([SAVINGS_GOAL]);

    await expect(
      goals.setStatus(USER, SAVINGS_GOAL_ID, "paused"),
    ).resolves.toEqual({ releasedBucketId: null });
  });

  it("refuses to change a goal that does not exist", async () => {
    const { goalsRepo, service: goals } = service([]);

    await expect(
      goals.setStatus(USER, SAVINGS_GOAL_ID, "paused"),
    ).rejects.toBeInstanceOf(GoalNotFoundError);
    expect(goalsRepo.statusChanges).toHaveLength(0);
  });
});
