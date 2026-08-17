import { describe, expect, it } from "vitest";
import { SafeToSpendService } from "@/server/services/safe-to-spend-service";
import type { AccountsRepository } from "@/server/repositories/accounts-repository";
import type { ProfilesRepository } from "@/server/repositories/profiles-repository";
import type { BillsRepository } from "@/server/repositories/bills-repository";
import type { DebtsRepository } from "@/server/repositories/debts-repository";
import type { PaychecksRepository } from "@/server/repositories/paychecks-repository";
import type { GoalsRepository } from "@/server/repositories/goals-repository";
import type {
  AccountBalance,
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
  async listDebtsByIds() {
    return [];
  }
  async listRateHistoryForDebts() {
    return new Map();
  }
  async applyAprChange() {
    return { historyId: null };
  }
}

class FakePaychecksRepository implements PaychecksRepository {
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
      savings: [] as SafeToSpendObligation[],
      goals: [] as SafeToSpendObligation[],
      extraDebt: [] as SafeToSpendObligation[],
      confirmedIncomeCents: 0n,
    };
  }
  async getAllocationById() {
    return null;
  }
  async updateAllocationStatus() {}
  async getPaycheckExpectedOn() {
    return null;
  }
}

class FakeGoalsRepository implements GoalsRepository {
  async listActiveGoals() {
    return [];
  }
  async listCommittedContributions(): Promise<SafeToSpendObligation[]> {
    return [];
  }
  async getGoalById() {
    return null;
  }
  async listFundingBucketsForGoals() {
    return [];
  }
  async listRealizedAllocationsForBuckets() {
    return [];
  }
  async findContributionBySourceAllocationId() {
    return null;
  }
  async insertGoalContribution() {
    return { id: "c1", inserted: true };
  }
  async incrementGoalCurrentCents() {}
}

describe("SafeToSpendService", () => {
  it("wires balances, buffer, and bills into the domain calculation", async () => {
    const service = new SafeToSpendService(
      new FakeAccountsRepository([
        {
          accountId: "11111111-1111-1111-1111-111111111111",
          balanceCents: 150_000n,
          isEmergencySavings: false,
          accountType: "checking",
        },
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

    const result = await service.calculate("user-1", {
      horizonStart: "2026-08-02T00:00:00.000Z",
      horizonEnd: "2026-08-15T00:00:00.000Z",
    });

    expect(result.spendableCashCents).toBe(150_000n);
    expect(result.amountCents).toBe(100_000n);
    expect(result.nextPaycheckDate).toBe("2026-08-15");
    expect(result.assumptions.length).toBeGreaterThan(0);
  });
});
