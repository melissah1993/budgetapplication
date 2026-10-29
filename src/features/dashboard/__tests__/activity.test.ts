import { describe, expect, it } from "vitest";
import { calculateBudgetRemaining } from "@/domain/budgets/calculate-budget-remaining";
import type { AccountGroupSummary } from "@/domain/accounts/account-roles";
import type { SafeToSpendAssessment } from "@/domain/cash-flow/safe-to-spend-readiness";
import { buildDashboardViewModel } from "@/features/dashboard";
import type { DashboardActivityInput } from "@/features/dashboard/activity";
import type {
  FinancialAccountRecord,
  TransactionRecord,
  TransactionType,
} from "@/types/finance";

const DINING = "22222222-2222-2222-2222-222222222222";
const unavailable: SafeToSpendAssessment = {
  status: "unavailable",
  missing: ["spendable_account"],
};

function row(
  month: string,
  transactionType: TransactionType,
  amountCents: bigint,
  bucketId: string | null = DINING,
): TransactionRecord {
  return {
    id: `${month}-${transactionType}-${amountCents}`,
    transactionType,
    amountCents,
    occurredAt: `${month}-04`,
    accountId: "account",
    bucketId,
    status: "settled",
  };
}

function activity(
  months: DashboardActivityInput["months"],
  reportingMonth = "2026-10",
): DashboardActivityInput {
  return {
    reportingMonth,
    currentMonth: "2026-10",
    span: { first: "2026-08-01", last: "2026-10-20" },
    buckets: [{ id: DINING, name: "Dining" }],
    months,
  };
}

function model(
  input: Partial<Parameters<typeof buildDashboardViewModel>[0]> = {},
) {
  return buildDashboardViewModel({
    setupIncomplete: false,
    safeToSpend: unavailable,
    budget: null,
    goals: [],
    ...input,
  });
}

describe("dashboard activity", () => {
  it("labels recorded income and spending as actual and excludes a transfer", () => {
    const view = model({
      activity: activity([
        {
          month: "2026-10",
          truncated: false,
          transactions: [
            row("2026-10", "income", 200_000n, null),
            row("2026-10", "purchase", 4_500n),
            row("2026-10", "transfer_out", 80_000n),
            row("2026-10", "credit_card_payment", 30_000n),
          ],
        },
      ]),
    });

    expect(view.income).toEqual({
      status: "actual",
      amount: "$2,000.00",
      comparison: null,
      truncated: false,
    });
    expect(view.spending).toEqual({
      status: "actual",
      amount: "$45.00",
      comparison: null,
      truncated: false,
    });
    expect(view.exclusionNote).toBeNull();
    if (view.spendingBreakdown.status !== "ready") {
      throw new Error("expected a spending chart");
    }
    expect(view.spendingBreakdown.total).toBe("$45.00");
    expect(view.spendingBreakdown.slices).toEqual([
      expect.objectContaining({
        name: "Dining",
        amount: "$45.00",
        percentLabel: "100%",
        href: "/transactions?month=2026-10&bucket=22222222-2222-2222-2222-222222222222",
      }),
    ]);
    expect(JSON.stringify(view)).not.toContain("800.00");
    expect(JSON.stringify(view)).not.toContain("300.00");
  });

  it("does not call an empty month zero, and compares only when both months were measured", () => {
    const withHistory = model({
      activity: activity([
        {
          month: "2026-09",
          truncated: false,
          transactions: [row("2026-09", "purchase", 2_000n)],
        },
        {
          month: "2026-10",
          truncated: false,
          transactions: [row("2026-10", "purchase", 5_000n)],
        },
      ]),
    });
    expect(withHistory.income).toEqual({
      status: "unavailable",
      message: "No income recorded for this month.",
      truncated: false,
    });
    expect(withHistory.spending).toMatchObject({
      status: "actual",
      amount: "$50.00",
      comparison: null,
    });

    const closedMonth = model({
      activity: activity(
        [
          {
            month: "2026-08",
            truncated: false,
            transactions: [row("2026-08", "purchase", 2_000n)],
          },
          {
            month: "2026-09",
            truncated: false,
            transactions: [row("2026-09", "purchase", 5_000n)],
          },
        ],
        "2026-09",
      ),
    });
    expect(closedMonth.spending).toMatchObject({
      amount: "$50.00",
      comparison: "$30.00 more than August",
    });

    const noHistory = model({
      activity: activity([
        {
          month: "2026-10",
          truncated: false,
          transactions: [row("2026-10", "purchase", 5_000n)],
        },
      ]),
    });
    expect(noHistory.spending).toMatchObject({ comparison: null });
  });

  it("marks income, spending, and the chart when the ledger month was cut off", () => {
    const view = model({
      activity: activity(
        [
          {
            month: "2026-09",
            truncated: true,
            transactions: [row("2026-09", "purchase", 2_000n)],
          },
        ],
        "2026-09",
      ),
    });
    expect(view.income).toMatchObject({ truncated: true });
    expect(view.spending).toMatchObject({ truncated: true });
    expect(view.spendingBreakdown).toMatchObject({ truncated: true });
    expect(view.flow).toMatchObject({ status: "actual", truncated: true });
  });

  it("shows a negative net and omits months with no recorded activity", () => {
    const view = model({
      activity: activity([
        {
          month: "2026-08",
          truncated: false,
          transactions: [row("2026-08", "transfer_in", 10_000n)],
        },
        {
          month: "2026-10",
          truncated: false,
          transactions: [
            row("2026-10", "income", 1_000n, null),
            row("2026-10", "purchase", 4_000n),
          ],
        },
      ]),
    });

    expect(view.flow.status).toBe("actual");
    if (view.flow.status !== "actual") return;
    expect(view.flow.months).toHaveLength(1);
    expect(view.flow.months[0]).toMatchObject({
      label: "Oct",
      income: "$10.00",
      spending: "$40.00",
      net: "-$30.00",
    });
  });

  it("links to earlier months only when the ledger already has them", () => {
    const current = model({
      activity: activity([
        { month: "2026-10", truncated: false, transactions: [] },
      ]),
    });
    expect(current.period).toEqual({
      label: "October 2026",
      previousHref: "/dashboard?month=2026-09",
      nextHref: null,
    });

    const previous = model({
      activity: activity(
        [{ month: "2026-09", truncated: false, transactions: [] }],
        "2026-09",
      ),
    });
    expect(previous.period).toEqual({
      label: "September 2026",
      previousHref: "/dashboard?month=2026-08",
      nextHref: "/dashboard",
    });
    expect(previous.planMonthNote).toContain("October 2026");
    expect(previous.planMonthNote?.toLowerCase()).not.toContain("remaining");
  });

  it("keeps cash unavailable until an included account exists", () => {
    expect(model().cash).toEqual({
      status: "unavailable",
      message: "Not available yet",
      protectedSavings: null,
    });

    const protectedOnly: AccountGroupSummary = {
      group: "protected",
      accounts: [{} as FinancialAccountRecord],
      totalCents: 50_000n,
    };
    const hidden = model({ cashGroups: [protectedOnly] }).cash;
    expect(hidden.status).toBe("unavailable");
    if (hidden.status !== "unavailable") return;
    expect(hidden.protectedSavings).toBe(
      "$500.00 in protected savings, not included",
    );

    const spendable: AccountGroupSummary = {
      group: "spendable",
      accounts: [{} as FinancialAccountRecord],
      totalCents: 12_500n,
    };
    const shown = model({ cashGroups: [spendable, protectedOnly] }).cash;
    expect(shown).toMatchObject({
      status: "available",
      total: "$125.00",
      timingLabel: "Today",
      periodNote: null,
    });

    const earlier = model({
      cashGroups: [spendable],
      activity: activity(
        [{ month: "2026-06", truncated: false, transactions: [] }],
        "2026-06",
      ),
    }).cash;
    expect(earlier).toMatchObject({
      timingLabel: "Today",
      periodNote:
        "This is today's balance, not the balance at the end of the reporting month.",
    });
  });

  it("marks a bucket over plan only after spending is recorded", () => {
    const budget = calculateBudgetRemaining({
      periodId: "11111111-1111-1111-1111-111111111111",
      targets: [
        {
          bucketId: DINING,
          bucketType: "discretionary",
          name: "Dining",
          plannedCents: 3_000n,
        },
      ],
      spendEntries: [
        {
          bucketId: DINING,
          amountCents: 5_000n,
          transactionType: "purchase",
          status: "settled",
        },
      ],
    });
    const view = model({ budget }).budget;
    expect(view.status).toBe("tracking");
    if (view.status !== "tracking") return;
    expect(view.buckets[0]).toMatchObject({
      actual: "$50.00",
      remaining: null,
      usageLabel: "Over plan",
      overLabel: "$20.00 over",
      percentLabel: "166.66%",
    });
    expect(view.discretionaryRemaining).toBeNull();
    expect(view.discretionaryOver).toBe("$20.00 over");
  });

  it("says zero spending only when refunds netted a measured month to zero", () => {
    const view = model({
      activity: activity([
        {
          month: "2026-10",
          truncated: false,
          transactions: [
            row("2026-10", "purchase", 2_000n),
            row("2026-10", "refund", 2_000n),
          ],
        },
      ]),
    });
    expect(view.spending).toMatchObject({
      status: "actual",
      amount: "$0.00",
    });
    expect(view.spendingBreakdown).toEqual({
      status: "empty",
      message: "Spending netted to zero after refunds.",
    });
  });
});
