import { describe, expect, it } from "vitest";
import { SafeToSpendService } from "@/server/services/safe-to-spend-service";
import type { AccountsRepository } from "@/server/repositories/accounts-repository";
import type { ProfilesRepository } from "@/server/repositories/profiles-repository";
import type { BillsRepository } from "@/server/repositories/bills-repository";
import type { DebtsRepository } from "@/server/repositories/debts-repository";
import type { DebtMinimumPayment } from "@/domain/cash-flow/safe-to-spend";
import type { FundedBill as BillRecord } from "@/domain/cash-flow/bill-funding";
import type {
  PayScheduleRecord,
  PaychecksRepository,
} from "@/server/repositories/paychecks-repository";
import type {
  GoalFundingTarget,
  GoalsRepository,
} from "@/server/repositories/goals-repository";
import type { PaycheckRecord } from "@/domain/paychecks/received";
import type {
  AccountBalance,
  FinancialAccountRecord,
  GoalRecord,
  MoneyCents,
  SafeToSpendObligation,
} from "@/types/finance";

class FakeAccountsRepository implements AccountsRepository {
  constructor(
    private readonly balances: AccountBalance[],
    private readonly accounts: FinancialAccountRecord[] = [],
  ) {}
  async listSpendableBalances(): Promise<AccountBalance[]> {
    return this.balances;
  }
  async listAccounts(): Promise<FinancialAccountRecord[]> {
    return this.accounts;
  }
  async getAccount() {
    return null;
  }
  async saveAccount(): Promise<string> {
    throw new Error("unused");
  }
  async setAccountClosed(): Promise<void> {
    throw new Error("unused");
  }
}

class FakeProfilesRepository implements ProfilesRepository {
  constructor(private readonly buffer: MoneyCents) {}
  async getRequiredCashBufferCents(): Promise<MoneyCents> {
    return this.buffer;
  }
  async setRequiredCashBufferCents(): Promise<void> {
    throw new Error("unused");
  }
  async getSettings() {
    return { timeZone: "UTC", onboardedAt: null };
  }
}

class FakeBillsRepository implements BillsRepository {
  constructor(private readonly bills: BillRecord[]) {}
  async countActiveBills(): Promise<number> {
    return this.bills.filter((bill) => bill.isActive).length;
  }
  async listBills(): Promise<BillRecord[]> {
    return this.bills;
  }
  async saveBill(): Promise<string> {
    throw new Error("unused");
  }
  async setBillActive(): Promise<void> {
    throw new Error("unused");
  }
  async deleteBill(): Promise<void> {
    throw new Error("unused");
  }
}

/** A monthly bill; synthetic. */
function monthlyBill(overrides: Partial<BillRecord>): BillRecord {
  return {
    id: "33333333-3333-3333-3333-333333333333",
    name: "Rent",
    frequency: "monthly",
    dueDay: 10,
    dueMonth: null,
    amountCents: 40_000n,
    amountKind: "fixed",
    paymentAccountId: null,
    isEssential: true,
    isAutopay: false,
    isCommitted: true,
    isActive: true,
    strategy: "before_due",
    scheduleId: null,
    ...overrides,
  };
}

class FakeDebtsRepository implements DebtsRepository {
  constructor(
    private readonly debts: { accountId: string; minimumCents: bigint }[] = [],
  ) {}
  async listMinimumPaymentsDue(): Promise<DebtMinimumPayment[]> {
    return this.debts.map((debt, index) => ({
      id: `77777777-7777-4777-8777-${String(index).padStart(12, "0")}`,
      label: "Card minimum payment",
      amountCents: debt.minimumCents,
      accountId: debt.accountId,
    }));
  }
  async listDebts() {
    return [];
  }
  async saveDebt(): Promise<string> {
    throw new Error("unused");
  }
  async setDebtActive(): Promise<void> {
    throw new Error("unused");
  }
}

class FakePaychecksRepository implements PaychecksRepository {
  constructor(
    private readonly allocations: {
      savings: SafeToSpendObligation[];
      goals: SafeToSpendObligation[];
      extraDebt: SafeToSpendObligation[];
    } = { savings: [], goals: [], extraDebt: [] },
    private readonly hasUpcomingPaycheck = true,
    private readonly records: PaycheckRecord[] = [],
  ) {}

  async listPaychecks(): Promise<PaycheckRecord[]> {
    return this.records;
  }
  async listReceivedAfter(_userId: string, afterDate: string) {
    return this.records.filter(
      (r) =>
        r.status === "received" &&
        r.receivedOn !== null &&
        r.receivedOn > afterDate,
    );
  }
  async savePaycheck(): Promise<void> {
    throw new Error("unused");
  }
  async deletePaycheck(): Promise<void> {
    throw new Error("unused");
  }

  async listSchedules(): Promise<PayScheduleRecord[]> {
    if (!this.hasUpcomingPaycheck) return [];
    // Paid on the 15th: from Aug 2, the next payday is Aug 15.
    return [
      {
        id: "s1",
        name: "Paycheck",
        cadence: "monthly",
        anchorDate: "2026-01-01",
        payDay: 15,
        secondPayDay: null,
        weekendRule: "none",
        amountCents: 200_000n,
        isActive: true,
      },
      // A paused schedule never sets the horizon.
      {
        id: "s2",
        name: "Paused",
        cadence: "monthly",
        anchorDate: "2026-01-01",
        payDay: 5,
        secondPayDay: null,
        weekendRule: "none",
        amountCents: 50_000n,
        isActive: false,
      },
    ];
  }
  async saveSchedule(): Promise<string> {
    throw new Error("unused");
  }
  async setScheduleActive(): Promise<void> {
    throw new Error("unused");
  }
  async deleteSchedule(): Promise<void> {
    throw new Error("unused");
  }
  async listCommittedAllocationsInHorizon() {
    return this.allocations;
  }
}

class FakeGoalsRepository implements GoalsRepository {
  constructor(private readonly recurring: SafeToSpendObligation[] = []) {}

  async listActiveGoals(): Promise<GoalRecord[]> {
    return [];
  }
  async getGoal(): Promise<GoalRecord | null> {
    return null;
  }
  async listGoals(): Promise<GoalRecord[]> {
    return this.listActiveGoals();
  }
  async saveGoal(): Promise<string> {
    throw new Error("unused");
  }
  async setGoalStatus(): Promise<string | null> {
    throw new Error("unused");
  }
  async listFundingTargetsForActivePeriod(): Promise<GoalFundingTarget[]> {
    return [];
  }
  async listRecurringFundingCommitments(): Promise<SafeToSpendObligation[]> {
    return this.recurring;
  }
}

const FUNDING_BUCKET = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";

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
        // Due Aug 10, inside Aug 2 – Aug 15.
        monthlyBill({}),
        // Due Aug 1, already past this month.
        monthlyBill({ id: "past", name: "Phone", dueDay: 1 }),
        // Due Aug 20, after the next payday.
        monthlyBill({ id: "later", name: "Internet", dueDay: 20 }),
        monthlyBill({ id: "paused", name: "Gym", isActive: false }),
        monthlyBill({ id: "loose", name: "Streaming", isCommitted: false }),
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

  it("reserves the period target and a one-off goal allocation when nothing is scheduled", async () => {
    const result = await service({
      goals: new FakeGoalsRepository([
        {
          id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
          label: "Savings → Emergency Fund",
          amountCents: 25_000n,
          sourceBucketId: FUNDING_BUCKET,
        },
      ]),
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

    expect(
      result.lineItems.filter((item) => item.type === "goal_contribution"),
    ).toHaveLength(2);
    expect(result.amountCents).toBe(120_000n);
  });

  it("reserves only the scheduled allocation, not the whole period target", async () => {
    // Biweekly user: $200/month funding bucket paid $100 per paycheck. Before
    // the next paycheck only $100 is committed — reserving the full $200 would
    // understate safe-to-spend by $100.
    const result = await service({
      goals: new FakeGoalsRepository([
        {
          id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
          label: "Savings → Emergency Fund",
          amountCents: 20_000n,
          sourceBucketId: FUNDING_BUCKET,
        },
      ]),
      paychecks: new FakePaychecksRepository({
        savings: [
          {
            id: "dddddddd-dddd-dddd-dddd-dddddddddddd",
            label: "Savings bucket",
            amountCents: 10_000n,
            sourceBucketId: FUNDING_BUCKET,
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
    ).toHaveLength(1);
    expect(
      result.lineItems.filter((item) => item.type === "goal_contribution"),
    ).toHaveLength(0);
    expect(result.amountCents).toBe(140_000n);
  });
});

describe("SafeToSpendService.assess", () => {
  const horizon = {
    horizonStart: "2026-08-02T00:00:00.000Z",
    horizonEnd: "2026-08-02T00:00:00.000Z",
  };
  const rent = monthlyBill({});

  function assessWith(opts: {
    accounts?: AccountBalance[];
    bills?: BillRecord[];
    hasUpcomingPaycheck?: boolean;
    releaseAmount?: boolean;
  }) {
    return new SafeToSpendService(
      new FakeAccountsRepository(opts.accounts ?? [checking]),
      new FakeProfilesRepository(0n),
      new FakeBillsRepository(opts.bills ?? [rent]),
      new FakeDebtsRepository(),
      new FakePaychecksRepository(
        { savings: [], goals: [], extraDebt: [] },
        opts.hasUpcomingPaycheck ?? true,
      ),
      new FakeGoalsRepository(),
      { releaseAmount: opts.releaseAmount ?? true },
    ).assess("user-1", horizon);
  }

  it("returns no amount at all for a brand-new account with no data", async () => {
    const assessment = await assessWith({
      accounts: [],
      bills: [],
      hasUpcomingPaycheck: false,
    });

    expect(assessment).toEqual({
      status: "unavailable",
      missing: ["spendable_account", "upcoming_paycheck", "recurring_bills"],
    });
    expect(assessment).not.toHaveProperty("result");
  });

  it("does not treat emergency savings as a spendable account", async () => {
    const assessment = await assessWith({
      accounts: [
        {
          accountId: "22222222-2222-2222-2222-222222222222",
          balanceCents: 500_000n,
          isEmergencySavings: true,
          accountType: "savings",
        },
      ],
    });

    expect(assessment).toEqual({
      status: "unavailable",
      missing: ["spendable_account"],
    });
  });

  it("stays unavailable while no bills are on file", async () => {
    const assessment = await assessWith({ bills: [] });

    expect(assessment).toEqual({
      status: "unavailable",
      missing: ["recurring_bills"],
    });
  });

  it("stays unavailable without an upcoming paycheck to bound the horizon", async () => {
    const assessment = await assessWith({ hasUpcomingPaycheck: false });

    expect(assessment).toEqual({
      status: "unavailable",
      missing: ["upcoming_paycheck"],
    });
  });

  it("calculates once every input exists", async () => {
    const assessment = await assessWith({});

    expect(assessment.status).toBe("available");
    if (assessment.status !== "available") return;
    // 150,000 checking - 40,000 rent
    expect(assessment.result.amountCents).toBe(110_000n);
    expect(assessment.result.nextPaycheckDate).toBe("2026-08-15");
  });

  it("releases the amount once every input exists", async () => {
    const released = await new SafeToSpendService(
      new FakeAccountsRepository([checking]),
      new FakeProfilesRepository(0n),
      new FakeBillsRepository([rent]),
      new FakeDebtsRepository(),
      new FakePaychecksRepository(),
      new FakeGoalsRepository(),
    ).assess("user-1", horizon);

    expect(released.status).toBe("available");
    if (released.status !== "available") return;
    expect(released.result.amountCents).toBe(110_000n);
  });

  it("can still withhold the amount when release is turned off", async () => {
    const withheld = await new SafeToSpendService(
      new FakeAccountsRepository([checking]),
      new FakeProfilesRepository(0n),
      new FakeBillsRepository([rent]),
      new FakeDebtsRepository(),
      new FakePaychecksRepository(),
      new FakeGoalsRepository(),
      { releaseAmount: false },
    ).assess("user-1", horizon);
    expect(withheld).toEqual({ status: "withheld" });
  });
});

describe("SafeToSpendService: paychecks marked received (3.3)", () => {
  const horizon = {
    horizonStart: "2026-08-02T00:00:00.000Z",
    horizonEnd: "2026-08-15T00:00:00.000Z",
  };
  const checkingRecord: FinancialAccountRecord = {
    id: checking.accountId,
    name: "Everyday checking",
    accountType: "checking",
    role: "spending",
    institutionName: null,
    maskedIdentifier: null,
    balanceCents: checking.balanceCents,
    balanceAsOf: "2026-07-31T18:00:00.000Z",
    closedAt: null,
    source: "manual",
  };
  const paycheck = (overrides: Partial<PaycheckRecord>): PaycheckRecord => ({
    id: "p",
    scheduleId: "s1",
    expectedOn: "2026-08-01",
    expectedAmountCents: 200_000n,
    status: "received",
    receivedOn: "2026-08-01",
    actualAmountCents: 198_000n,
    ...overrides,
  });

  function calc(records: PaycheckRecord[]) {
    return new SafeToSpendService(
      new FakeAccountsRepository([checking], [checkingRecord]),
      new FakeProfilesRepository(0n),
      new FakeBillsRepository([]),
      new FakeDebtsRepository(),
      new FakePaychecksRepository(undefined, true, records),
      new FakeGoalsRepository(),
    ).calculate("user-1", horizon);
  }

  it("adds pay received after the balance was confirmed, at the amount received", async () => {
    const result = await calc([paycheck({})]);
    expect(result.amountCents).toBe(150_000n + 198_000n);
  });

  it("doesn't add pay received before the balance was confirmed", async () => {
    const result = await calc([paycheck({ receivedOn: "2026-07-30" })]);
    expect(result.amountCents).toBe(150_000n);
  });

  it("never adds expected or skipped pay", async () => {
    const result = await calc([
      paycheck({
        status: "expected",
        receivedOn: null,
        actualAmountCents: null,
      }),
      paycheck({
        id: "q",
        expectedOn: "2026-07-15",
        status: "skipped",
        receivedOn: null,
        actualAmountCents: null,
      }),
    ]);
    expect(result.amountCents).toBe(150_000n);
  });

  it("moves the horizon past a payday already marked received", async () => {
    const result = await calc([
      paycheck({ expectedOn: "2026-08-15", receivedOn: "2026-08-01" }),
    ]);
    expect(result.nextPaycheckDate).toBe("2026-09-15");
  });
});

describe("phase 4 inputs", () => {
  const horizon = {
    horizonStart: "2026-08-01T00:00:00.000Z",
    horizonEnd: "2026-08-15T00:00:00.000Z",
  };
  const checkingAccount: FinancialAccountRecord = {
    id: checking.accountId,
    name: "Everyday checking",
    accountType: "checking",
    role: "spending",
    institutionName: null,
    maskedIdentifier: null,
    balanceCents: checking.balanceCents,
    balanceAsOf: "2026-07-31T18:00:00.000Z",
    closedAt: null,
    source: "manual",
  };

  function phase4Service(
    accounts: FakeAccountsRepository,
    bills: BillRecord[],
    buffer: MoneyCents,
    debts = new FakeDebtsRepository(),
  ) {
    return new SafeToSpendService(
      accounts,
      new FakeProfilesRepository(buffer),
      new FakeBillsRepository(bills),
      debts,
      new FakePaychecksRepository(),
      new FakeGoalsRepository(),
    );
  }

  describe("a bill paid from a card", () => {
    const cardId = "44444444-4444-4444-4444-444444444444";
    const accounts = () =>
      new FakeAccountsRepository(
        [checking],
        [
          checkingAccount,
          {
            ...checkingAccount,
            id: cardId,
            name: "Rewards card",
            accountType: "credit_card",
          },
        ],
      );
    const streamBill = monthlyBill({
      id: "55555555-5555-4555-8555-555555555555",
      name: "Stream",
      amountCents: 2_000n,
      paymentAccountId: cardId,
    });

    it("is reserved while no debt reserves the card's payment", async () => {
      const result = await phase4Service(
        accounts(),
        [streamBill],
        0n,
      ).calculate("user-1", horizon);

      const labels = result.lineItems.map((item) => item.label);
      expect(labels).toContain("Stream");
      expect(result.amountCents).toBe(148_000n);
    });

    it("gives way to the card's minimum when the minimum is larger", async () => {
      const result = await phase4Service(
        accounts(),
        [streamBill],
        0n,
        new FakeDebtsRepository([{ accountId: cardId, minimumCents: 3_500n }]),
      ).calculate("user-1", horizon);

      const labels = result.lineItems.map((item) => item.label);
      expect(labels).not.toContain("Stream");
      expect(labels).toContain("Card minimum payment");
      expect(result.amountCents).toBe(146_500n);
    });

    it("replaces the card's minimum when its bills are larger", async () => {
      // $25 minimum, $300 of bills on the card before payday: $300 is held.
      const result = await phase4Service(
        accounts(),
        [
          { ...streamBill, amountCents: 20_000n },
          monthlyBill({
            id: "66666666-6666-4666-8666-666666666666",
            name: "Phone",
            amountCents: 10_000n,
            paymentAccountId: cardId,
          }),
        ],
        0n,
        new FakeDebtsRepository([{ accountId: cardId, minimumCents: 2_500n }]),
      ).calculate("user-1", horizon);

      const labels = result.lineItems.map((item) => item.label);
      expect(labels).toEqual(expect.arrayContaining(["Stream", "Phone"]));
      expect(labels).not.toContain("Card minimum payment");
      expect(result.amountCents).toBe(120_000n);
    });
  });

  it("keeps using a stale balance and says the amount is based on stale data", async () => {
    const result = await phase4Service(
      new FakeAccountsRepository([
        {
          ...checking,
          name: "Everyday checking",
          balanceAsOf: "2026-07-01T00:00:00.000Z",
        },
      ]),
      [],
      0n,
    ).calculate("user-1", horizon);

    expect(result.amountCents).toBe(150_000n);
    expect(result.warnings.join(" ")).toContain("based on stale data");
    expect(result.warnings.join(" ")).toContain("Everyday checking");
  });

  it("changes the amount when the cash buffer changes (4.9)", async () => {
    const withBuffer = (buffer: bigint) =>
      phase4Service(
        new FakeAccountsRepository([checking]),
        [],
        buffer,
      ).calculate("user-1", horizon);

    const low = await withBuffer(1_000n);
    const high = await withBuffer(6_000n);
    expect(low.amountCents - high.amountCents).toBe(5_000n);
  });

  it("subtracts a pending purchase on checking and ignores a card purchase", async () => {
    const cardId = "44444444-4444-4444-8444-444444444444";
    const result = await new SafeToSpendService(
      new FakeAccountsRepository([checking]),
      new FakeProfilesRepository(0n),
      new FakeBillsRepository([]),
      new FakeDebtsRepository(),
      new FakePaychecksRepository(),
      new FakeGoalsRepository(),
      {
        pending: {
          async listPending() {
            return [
              {
                accountId: checking.accountId,
                transactionType: "purchase",
                amountCents: 1_200n,
              },
              {
                accountId: cardId,
                transactionType: "purchase",
                amountCents: 8_000n,
              },
              {
                accountId: checking.accountId,
                transactionType: "income",
                amountCents: 50_000n,
              },
            ];
          },
        },
      },
    ).calculate("user-1", horizon);

    expect(result.amountCents).toBe(148_800n);
    expect(
      result.lineItems.find((item) => item.type === "pending_authorization")
        ?.amountCents,
    ).toBe(-1_200n);
  });
});
