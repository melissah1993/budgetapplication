import { describe, expect, it } from "vitest";
import type { BillRecord } from "@/domain/cash-flow/bills";
import type { PayScheduleRecord } from "@/domain/paychecks/schedule";
import { buildBillsViewModel, FUNDING_NOT_PLANNED } from "@/features/bills";
import type { FinancialAccountRecord } from "@/types/finance";

// Synthetic data. 2026-10-20 is a Tuesday.
const TODAY = "2026-10-20";

const checking: FinancialAccountRecord = {
  id: "acct",
  name: "Everyday checking",
  accountType: "checking",
  role: "spending",
  institutionName: null,
  maskedIdentifier: "1234",
  balanceCents: 100_000n,
  balanceAsOf: null,
  closedAt: null,
  source: "manual",
};

const oldCard: FinancialAccountRecord = {
  ...checking,
  id: "old",
  name: "Old checking",
  maskedIdentifier: null,
  closedAt: "2026-09-01T00:00:00Z",
};

function bill(overrides: Partial<BillRecord>): BillRecord {
  return {
    id: "rent",
    name: "Rent",
    frequency: "monthly",
    dueDay: 1,
    dueMonth: null,
    amountCents: 150_000n,
    amountKind: "fixed",
    paymentAccountId: "acct",
    isEssential: true,
    isAutopay: true,
    isCommitted: true,
    isActive: true,
    ...overrides,
  };
}

// Paid on the 15th and the last day: next payday Fri, Oct 30 (Oct 31 is a Saturday).
const schedule: PayScheduleRecord = {
  id: "s",
  name: "Main job",
  cadence: "semimonthly",
  anchorDate: "2026-01-01",
  payDay: 15,
  secondPayDay: 31,
  weekendRule: "previous_business_day",
  amountCents: 200_000n,
  isActive: true,
};

const bills = [
  bill({}),
  bill({
    id: "power",
    name: "Electric",
    dueDay: 28,
    amountCents: 12_000n,
    amountKind: "variable",
    isAutopay: false,
  }),
  bill({
    id: "car",
    name: "Car insurance",
    frequency: "annual",
    dueDay: 15,
    dueMonth: 3,
    amountCents: 90_000n,
    isEssential: false,
    paymentAccountId: "old",
  }),
  bill({
    id: "water",
    name: "Water",
    frequency: "quarterly",
    dueDay: 31,
    dueMonth: 11,
    amountCents: 6_000n,
    paymentAccountId: null,
  }),
];

const model = () =>
  buildBillsViewModel(
    { bills, accounts: [checking, oldCard], schedules: [schedule] },
    TODAY,
  );

describe("buildBillsViewModel", () => {
  it("describes each bill: cadence, next due date, account, and kind", () => {
    const [rent, electric, car, water] = model().bills;

    expect(rent).toMatchObject({
      amountLabel: "$1,500.00",
      periodLabel: "/ month",
      cadenceLabel: "Monthly · due the 1st",
      nextDueLabel: "Next due Sun, Nov 1, 2026",
      accountLabel: "Paid from Everyday checking •••• 1234",
      essentialLabel: "Essential",
      isEstimate: false,
    });
    expect(electric).toMatchObject({
      amountLabel: "$120.00",
      isEstimate: true,
      nextDueLabel: "Next due Wed, Oct 28, 2026",
    });
    expect(car).toMatchObject({
      periodLabel: "/ year",
      cadenceLabel: "Yearly · due Mar 15",
      nextDueLabel: "Next due Mon, Mar 15, 2027",
      accountLabel: "Paid from Old checking (closed)",
      essentialLabel: "Optional",
    });
    expect(water).toMatchObject({
      periodLabel: "/ quarter",
      cadenceLabel: "Every 3 months · Feb, May, Aug, Nov · the last day",
      nextDueLabel: "Next due Mon, Nov 30, 2026",
      accountLabel: "No account chosen",
    });
  });

  it("shows autopay and funding as separate facts (3.5)", () => {
    const [rent, electric] = model().bills;
    expect(rent).toMatchObject({
      autopayLabel: "Autopay on",
      fundingLabel: FUNDING_NOT_PLANNED,
    });
    expect(electric).toMatchObject({
      autopayLabel: "Autopay off",
      fundingLabel: FUNDING_NOT_PLANNED,
    });
  });

  it("lists every bill due before the next payday with its date and amount (3.6)", () => {
    expect(model().dueSoon).toEqual({
      status: "ready",
      paydayLabel: "Fri, Oct 30, 2026",
      items: [
        {
          key: "power:2026-10-28",
          dateLabel: "Wed, Oct 28, 2026",
          name: "Electric",
          amountLabel: "$120.00",
          isEstimate: true,
        },
      ],
      totalLabel: "$120.00 due by Fri, Oct 30, 2026",
    });
  });

  it("asks for a pay schedule before it can say what's due", () => {
    const view = buildBillsViewModel(
      { bills, accounts: [checking], schedules: [] },
      TODAY,
    );
    expect(view.dueSoon).toEqual({ status: "no_payday" });
  });

  it("leaves paused bills out of what's due and lists them last", () => {
    const view = buildBillsViewModel(
      {
        bills: [
          bill({ id: "power", name: "Electric", dueDay: 28, isActive: false }),
          bill({}),
        ],
        accounts: [checking],
        schedules: [schedule],
      },
      TODAY,
    );
    expect(view.bills.map((b) => b.name)).toEqual(["Rent", "Electric"]);
    expect(view.bills[1]!.nextDueLabel).toBeNull();
    expect(view.dueSoon).toMatchObject({ items: [] });
  });

  it("offers only open accounts to pay from", () => {
    expect(model().accountOptions).toEqual([
      { value: "acct", label: "Everyday checking •••• 1234" },
    ]);
  });

  it("starts the edit form from the saved bill", () => {
    expect(model().bills[3]!.form).toEqual({
      id: "water",
      name: "Water",
      amountKind: "fixed",
      amountCents: 6_000n,
      frequency: "quarterly",
      dueDay: 31,
      dueMonth: 11,
      paymentAccountId: null,
      isEssential: true,
      isAutopay: true,
    });
  });
});
