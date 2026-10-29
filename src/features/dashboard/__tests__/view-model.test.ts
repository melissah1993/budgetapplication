import { describe, expect, it } from "vitest";
import { calculateBudgetRemaining } from "@/domain/budgets/calculate-budget-remaining";
import type { SafeToSpendAssessment } from "@/domain/cash-flow/safe-to-spend-readiness";
import {
  DEBT_FORECAST_UNAVAILABLE,
  buildDashboardViewModel,
} from "@/features/dashboard";
import type { BudgetSpendEntry, GoalSummary } from "@/types/finance";

const DINING = "22222222-2222-2222-2222-222222222222";
const TRAVEL = "33333333-3333-3333-3333-333333333333";

const unavailable: SafeToSpendAssessment = {
  status: "unavailable",
  missing: ["spendable_account", "upcoming_paycheck", "recurring_bills"],
};

/** Synthetic plan; amounts are illustrative only. */
function budget(spendEntries: BudgetSpendEntry[] = []) {
  return calculateBudgetRemaining({
    periodId: "11111111-1111-1111-1111-111111111111",
    targets: [
      {
        bucketId: DINING,
        bucketType: "discretionary",
        name: "Dining",
        plannedCents: 30_000n,
      },
      {
        bucketId: TRAVEL,
        bucketType: "savings",
        name: "Travel",
        plannedCents: 20_000n,
      },
    ],
    spendEntries,
  });
}

function goal(overrides: Partial<GoalSummary> = {}): GoalSummary {
  return {
    id: "44444444-4444-4444-4444-444444444444",
    name: "Trip",
    goalType: "travel",
    amounts: { kind: "savings", targetCents: 200_000n, fundedCents: 50_000n },
    status: "active",
    priority: 2,
    targetDate: null,
    fundingBuckets: [
      {
        bucketId: TRAVEL,
        bucketName: "Travel",
        bucketType: "savings",
        recurringCommittedCents: 20_000n,
      },
    ],
    forecast: {
      status: "available",
      trajectory: {
        status: "on_track",
        projectedCompletionDate: "2027-06-13",
        monthsRemaining: 8,
        remainingCents: 150_000n,
        recurringCommittedCents: 20_000n,
        assumptions: [],
      },
    },
    requiredMonthly: null,
    ...overrides,
  };
}

function model(
  overrides: Partial<Parameters<typeof buildDashboardViewModel>[0]> = {},
) {
  return buildDashboardViewModel({
    setupIncomplete: false,
    safeToSpend: unavailable,
    budget: budget(),
    goals: [],
    ...overrides,
  });
}

describe("buildDashboardViewModel — safe to spend", () => {
  it("carries no amount when inputs are missing, only what is needed", () => {
    const { safeToSpend } = model();

    expect(safeToSpend.status).toBe("unavailable");
    expect(safeToSpend).not.toHaveProperty("amount");
    if (safeToSpend.status !== "unavailable") return;
    expect(safeToSpend.missing).toHaveLength(3);
  });

  it("formats a calculated result, including a negative one", () => {
    const { safeToSpend } = model({
      safeToSpend: {
        status: "available",
        result: {
          amountCents: -12_345n,
          horizonStart: "2026-10-13T00:00:00.000Z",
          horizonEnd: "2026-10-23T23:59:59.000Z",
          spendableCashCents: 10_000n,
          reservedCents: 22_345n,
          lineItems: [
            {
              type: "spendable_cash",
              label: "Spendable checking/cash balances",
              amountCents: 10_000n,
            },
          ],
          warnings: ["Safe to spend is negative by $123.45."],
          assumptions: ["Assumption"],
          nextPaycheckDate: "2026-10-23",
        },
      },
    });

    expect(safeToSpend).toMatchObject({
      status: "available",
      amount: "-$123.45",
      nextPaycheckDate: "Oct 23, 2026",
      warnings: ["Safe to spend is negative by $123.45."],
    });
  });
});

describe("buildDashboardViewModel — monthly plan", () => {
  it("shows the plan only, with no remaining figures, before any spending", () => {
    const view = model().budget;

    expect(view).toEqual({
      status: "planned",
      totalPlanned: "$500.00",
      discretionaryRemaining: null,
      discretionaryOver: null,
      buckets: [
        {
          id: DINING,
          name: "Dining",
          typeLabel: "Discretionary",
          planned: "$300.00",
          remaining: null,
        },
        {
          id: TRAVEL,
          name: "Travel",
          typeLabel: "Savings",
          planned: "$200.00",
          remaining: null,
        },
      ],
    });
  });

  it("adds remaining figures once spending has been recorded", () => {
    const view = model({
      budget: budget([
        {
          bucketId: DINING,
          amountCents: 12_000n,
          transactionType: "purchase",
          status: "settled",
        },
      ]),
    }).budget;

    expect(view).toMatchObject({
      status: "tracking",
      totalPlanned: "$500.00",
      discretionaryRemaining: "$180.00",
    });
    if (view.status !== "tracking") return;
    expect(view.buckets[0]?.remaining).toBe("$180.00");
  });

  it("does not let an internal transfer count as spending", () => {
    const view = model({
      budget: budget([
        {
          bucketId: DINING,
          amountCents: 12_000n,
          transactionType: "transfer_out",
          status: "settled",
        },
      ]),
    }).budget;

    expect(view.status).toBe("planned");
  });

  it("shows no plan while setup is incomplete", () => {
    expect(model({ setupIncomplete: true, budget: null }).budget).toEqual({
      status: "setup_incomplete",
    });
  });

  it("says so when the plan has no buckets", () => {
    const empty = calculateBudgetRemaining({
      periodId: "11111111-1111-1111-1111-111111111111",
      targets: [],
      spendEntries: [],
    });
    expect(model({ budget: empty }).budget).toEqual({ status: "no_buckets" });
  });
});

describe("buildDashboardViewModel — goals", () => {
  it("shows a funded savings goal with its projection", () => {
    expect(model({ goals: [goal()] }).goals[0]).toEqual({
      id: "44444444-4444-4444-4444-444444444444",
      name: "Trip",
      amountLabel: "$500.00 / $2,000.00",
      progress: 25,
      fundingLabel: "Funded by Travel",
      monthlyFunding: "$200.00 / mo",
      trackLabel: "On track",
      forecastLabel: "Projected Jun 13, 2027 · On track",
    });
  });

  it("says a goal has no funding source instead of projecting one", () => {
    const view = model({
      goals: [
        goal({
          fundingBuckets: [],
          forecast: { status: "unavailable", reason: "no_funding_source" },
        }),
      ],
    }).goals[0];

    expect(view?.fundingLabel).toBe("No funding source");
    expect(view?.forecastLabel).toBeNull();
  });

  it("shows a debt goal as a starting balance with no forecast or progress", () => {
    const view = model({
      goals: [
        goal({
          name: "Pay Off Card",
          goalType: "debt_payoff",
          amounts: {
            kind: "debt",
            startingBalanceCents: 340_000n,
            paidDownCents: 0n,
          },
          forecast: {
            status: "unavailable",
            reason: "debt_requires_rate_history",
          },
        }),
      ],
    }).goals[0];

    expect(view).toMatchObject({
      amountLabel: "Starting balance $3,400.00",
      progress: null,
      forecastLabel: DEBT_FORECAST_UNAVAILABLE,
    });
  });

  it("shows what has been paid toward a debt goal without implying a balance", () => {
    const view = model({
      goals: [
        goal({
          goalType: "debt_payoff",
          amounts: {
            kind: "debt",
            startingBalanceCents: 340_000n,
            paidDownCents: 50_000n,
          },
          forecast: {
            status: "unavailable",
            reason: "debt_requires_rate_history",
          },
        }),
      ],
    }).goals[0];

    expect(view?.amountLabel).toBe("$500.00 paid · Starting balance $3,400.00");
    expect(view?.progress).toBeNull();
  });
});
