import { describe, expect, it } from "vitest";
import { SafeToSpendService } from "@/server/services/safe-to-spend-service";
import type { AccountsRepository } from "@/server/repositories/accounts-repository";
import type { ProfilesRepository } from "@/server/repositories/profiles-repository";
import type { BillsRepository } from "@/server/repositories/bills-repository";
import type { DebtsRepository } from "@/server/repositories/debts-repository";
import type { PaychecksRepository } from "@/server/repositories/paychecks-repository";
import type {
  CommittedGoalContributions,
  GoalFundingTarget,
  GoalsRepository,
} from "@/server/repositories/goals-repository";
import type {
  AccountBalance,
  GoalRecord,
  MoneyCents,
  SafeToSpendObligation,
} from "@/types/finance";

class FakeAccountsRepository implements AccountsRepository {
  constructor(private readonly balances: AccountBalance[]) {}
  async listSpendableBalances(): Promise<AccountBalance[]> {
    return this.balances;
  }
}

class FakeProfilesRepository implements ProfilesRepository {
  constructor(private readonly buffer: MoneyCents) {}
  async getRequiredCashBufferCents(): Promise<MoneyCents> {
    return this.buffer;
  }
}

class FakeBillsRepository implements BillsRepository {
  constructor(private readonly bills: SafeToSpendObligation[]) {}
  async listCommittedDueBefore(): Promise<SafeToSpendObligation[]> {
    return this.bills;
  }
}

class FakeDebtsRepository implements DebtsRepository {
  async listMinimumPaymentsDue(): Promise<SafeToSpendObligation[]> {
    return [];
  }
}

class FakePaychecksRepository implements PaychecksRepository {
  constructor(
    private readonly allocations: {
      savings: SafeToSpendObligation[];
      goals: SafeToSpendObligation[];
      extraDebt: SafeToSpendObligation[];
    } = { savings: [], goals: [], extraDebt: [] },
  ) {}

  async getNextPaycheck() {
    return {
      id: "p1",
      expectedOn: "2026-08-15",
      expectedAmountCents: 200_000n,
      status: "expected",
    };
  }
  async listCommittedAllocationsInHorizon() {
    return {
      ...this.allocations,
      confirmedIncomeCents: 0n,
    };
  }
}

class FakeGoalsRepository implements GoalsRepository {
  constructor(
    private readonly contributions: CommittedGoalContributions = {
      obligations: [],
      fundingBucketIds: [],
    },
  ) {}

  async listActiveGoals(): Promise<GoalRecord[]> {
    return [];
  }
  async getGoal(): Promise<GoalRecord | null> {
    return null;
  }
  async listFundingTargetsForActivePeriod(): Promise<GoalFundingTarget[]> {
    return [];
  }
  async listCommittedContributions(): Promise<CommittedGoalContributions> {
    return this.contributions;
  }
}

const checking = {
  accountId: "11111111-1111-1111-1111-111111111111",
  balanceCents: 150_000n,
  isEmergencySavings: false,
  accountType: "checking" as const,
};

function service(opts?: {
  goals?: FakeGoalsRepository;
  paychecks?: FakePaychecksRepository;
}) {
  return new SafeToSpendService(
    new FakeAccountsRepository([checking]),
    new FakeProfilesRepository(0n),
    new FakeBillsRepository([]),
    new FakeDebtsRepository(),
    opts?.paychecks ?? new FakePaychecksRepository(),
    opts?.goals ?? new FakeGoalsRepository(),
  );
}

describe("SafeToSpendService", () => {
  it("wires balances, buffer, and bills into the domain calculation", async () => {
    const calc = new SafeToSpendService(
      new FakeAccountsRepository([
        checking,
        {
          accountId: "22222222-2222-2222-2222-222222222222",
          balanceCents: 500_000n,
          isEmergencySavings: true,
          accountType: "savings",
        },
      ]),
      new FakeProfilesRepository(10_000n),
      new FakeBillsRepository([
        {
          id: "33333333-3333-3333-3333-333333333333",
          label: "Rent",
          amountCents: 40_000n,
          dueDate: "2026-08-10",
        },
      ]),
      new FakeDebtsRepository(),
      new FakePaychecksRepository(),
      new FakeGoalsRepository(),
    );

    const result = await calc.calculate("user-1", {
      horizonStart: "2026-08-02T00:00:00.000Z",
      horizonEnd: "2026-08-15T00:00:00.000Z",
    });

    expect(result.spendableCashCents).toBe(150_000n);
    expect(result.amountCents).toBe(100_000n);
    expect(result.nextPaycheckDate).toBe("2026-08-15");
    expect(result.assumptions.length).toBeGreaterThan(0);
  });

  it("uses bucket-target recurring commitments and one-off goal allocations once", async () => {
    const result = await service({
      goals: new FakeGoalsRepository({
        obligations: [
          {
            id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
            label: "Savings → Emergency Fund",
            amountCents: 25_000n,
            sourceBucketId: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
          },
          {
            id: "cccccccc-cccc-cccc-cccc-cccccccccccc",
            label: "Bonus to Emergency Fund",
            amountCents: 5_000n,
          },
        ],
        fundingBucketIds: ["bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb"],
      }),
      paychecks: new FakePaychecksRepository({
        savings: [],
        extraDebt: [],
        goals: [
          {
            id: "cccccccc-cccc-cccc-cccc-cccccccccccc",
            label: "Bonus to Emergency Fund",
            amountCents: 5_000n,
          },
        ],
      }),
    }).calculate("user-1", {
      horizonStart: "2026-08-02T00:00:00.000Z",
      horizonEnd: "2026-08-15T00:00:00.000Z",
    });

    const goalLines = result.lineItems.filter(
      (item) => item.type === "goal_contribution",
    );
    expect(goalLines).toHaveLength(2);
    expect(result.amountCents).toBe(120_000n);
  });

  it("does not also reserve a savings allocation to a funding bucket", async () => {
    const fundingBucketId = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
    const result = await service({
      goals: new FakeGoalsRepository({
        obligations: [
          {
            id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
            label: "Savings → Emergency Fund",
            amountCents: 25_000n,
            sourceBucketId: fundingBucketId,
          },
        ],
        fundingBucketIds: [fundingBucketId],
      }),
      paychecks: new FakePaychecksRepository({
        savings: [
          {
            id: "dddddddd-dddd-dddd-dddd-dddddddddddd",
            label: "Savings bucket",
            amountCents: 25_000n,
            sourceBucketId: fundingBucketId,
          },
        ],
        goals: [],
        extraDebt: [],
      }),
    }).calculate("user-1", {
      horizonStart: "2026-08-02T00:00:00.000Z",
      horizonEnd: "2026-08-15T00:00:00.000Z",
    });

    expect(
      result.lineItems.filter((item) => item.type === "committed_savings"),
    ).toHaveLength(0);
    expect(
      result.lineItems.filter((item) => item.type === "goal_contribution"),
    ).toHaveLength(1);
    expect(result.amountCents).toBe(125_000n);
  });
});
