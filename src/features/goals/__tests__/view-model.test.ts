import { describe, expect, it } from "vitest";
import {
  DEBT_FORECAST_UNAVAILABLE,
  REQUIRED_MONTHLY_ASSUMPTION,
  buildGoalsViewModel,
  describeForecast,
  describeRequiredMonthly,
  emptyGoalForm,
  goalTypeOptions,
  priorityFromRank,
} from "@/features/goals";
import type {
  BudgetPlan,
  GoalForecast,
  GoalSummary,
  GoalTrajectory,
} from "@/types/finance";

const TRAVEL_BUCKET = "33333333-3333-4333-8333-333333333333";
const DEBT_BUCKET = "44444444-4444-4444-8444-444444444444";

function trajectory(patch: Partial<GoalTrajectory> = {}): GoalTrajectory {
  return {
    status: "on_track",
    projectedCompletionDate: "2027-06-13",
    monthsRemaining: 8,
    remainingCents: 150_000n,
    recurringCommittedCents: 20_000n,
    assumptions: ["This is a linear projection, not a guarantee."],
    ...patch,
  };
}

function available(patch: Partial<GoalTrajectory> = {}): GoalForecast {
  return { status: "available", trajectory: trajectory(patch) };
}

/** Synthetic goal; amounts are illustrative only. */
function goal(overrides: Partial<GoalSummary> = {}): GoalSummary {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    name: "Trip",
    goalType: "travel",
    amounts: { kind: "savings", targetCents: 200_000n, fundedCents: 50_000n },
    status: "active",
    priority: 2,
    targetDate: "2027-09-01",
    fundingBuckets: [
      {
        bucketId: TRAVEL_BUCKET,
        bucketName: "Travel",
        bucketType: "savings",
        recurringCommittedCents: 20_000n,
      },
    ],
    forecast: available(),
    requiredMonthly: null,
    ...overrides,
  };
}

const plan: BudgetPlan = {
  monthStartsOn: "2026-10-01",
  buckets: [
    {
      id: "22222222-2222-4222-8222-222222222222",
      name: "Groceries",
      bucketType: "essential",
      plannedCents: 65_000n,
      capType: "soft",
      fundedGoal: null,
    },
    {
      id: TRAVEL_BUCKET,
      name: "Travel",
      bucketType: "savings",
      plannedCents: 20_000n,
      capType: "none",
      fundedGoal: { id: "11111111-1111-4111-8111-111111111111", name: "Trip" },
    },
    {
      id: DEBT_BUCKET,
      name: "Debt Payments",
      bucketType: "debt",
      plannedCents: 25_000n,
      capType: "none",
      fundedGoal: null,
    },
  ],
  totalPlannedCents: 110_000n,
  archived: [],
};

function card(overrides: Partial<GoalSummary> = {}) {
  const [first] = buildGoalsViewModel([goal(overrides)], plan).open;
  if (!first) throw new Error("expected an open goal");
  return first;
}

describe("buildGoalsViewModel — a funded savings goal", () => {
  it("shows progress, the bucket and its monthly amount, and a labeled projection", () => {
    expect(card()).toMatchObject({
      name: "Trip",
      typeLabel: "Travel",
      kind: "savings",
      priorityLabel: "Medium priority",
      amountLabel: "$500.00 / $2,000.00",
      progress: 25,
      fundingLabel: "Funded by Travel · $200.00 / mo",
      fundingBucketName: "Travel",
      forecastLabel: "Projected completion Jun 13, 2027.",
      targetDateLabel: "Target date Sep 1, 2027",
      assumptions: ["This is a linear projection, not a guarantee."],
    });
  });

  it("marks it on track and as a projection, never as a certainty", () => {
    expect(card().badges).toEqual([
      { tone: "success", label: "On track" },
      { tone: "info", label: "Projection" },
    ]);
  });

  it("prefills the edit form with the same row's values", () => {
    expect(card().form).toEqual({
      id: "11111111-1111-4111-8111-111111111111",
      name: "Trip",
      goalType: "travel",
      goalAmount: "2000",
      progressAmount: "500",
      targetDate: "2027-09-01",
      priority: "medium",
      fundingBucketId: TRAVEL_BUCKET,
      linkedDebtId: null,
    });
  });
});

describe("buildGoalsViewModel — every state", () => {
  it("behind: off track, with the date falling after the target", () => {
    const view = card({
      forecast: available({
        status: "off_track",
        projectedCompletionDate: "2028-01-13",
      }),
    });

    expect(view.badges[0]).toEqual({ tone: "warning", label: "Off track" });
    expect(view.forecastLabel).toBe(
      "Projected completion Jan 13, 2028 — after the target date.",
    );
  });

  it("off track with no date says a date cannot be projected", () => {
    const view = card({
      forecast: available({
        status: "off_track",
        projectedCompletionDate: null,
        monthsRemaining: null,
      }),
    });

    expect(view.forecastLabel).toBe(
      "A completion date cannot be projected from the current monthly amount.",
    );
  });

  it("funded", () => {
    const view = card({
      amounts: {
        kind: "savings",
        targetCents: 200_000n,
        fundedCents: 200_000n,
      },
      forecast: available({ status: "funded", monthsRemaining: 0 }),
    });

    expect(view.badges[0]).toEqual({ tone: "success", label: "Funded" });
    expect(view.progress).toBe(100);
    expect(view.forecastLabel).toBe("The target amount is funded.");
  });

  it("not started", () => {
    const view = card({
      amounts: { kind: "savings", targetCents: 200_000n, fundedCents: 0n },
    });

    expect(view.badges).toContainEqual({
      tone: "neutral",
      label: "Not started",
    });
    expect(view.progress).toBe(0);
  });

  it("no target date", () => {
    expect(card({ targetDate: null })).toMatchObject({
      targetDateLabel: "No target date",
      form: { targetDate: "" },
    });
  });

  it("no funding source: no projection, and no stale one either", () => {
    const view = card({
      fundingBuckets: [],
      forecast: { status: "unavailable", reason: "no_funding_source" },
    });

    expect(view.fundingLabel).toBe("No funding source");
    expect(view.fundingBucketName).toBeNull();
    expect(view.badges).toEqual([
      { tone: "warning", label: "No funding source" },
    ]);
    expect(view.forecastLabel).toBe("Link a bucket to see a projection.");
    expect(view.assumptions).toEqual([]);
    expect(view.form.fundingBucketId).toBeNull();
  });

  it("paused: still funded, but not shown as on track", () => {
    const view = card({
      status: "paused",
      forecast: { status: "unavailable", reason: "paused" },
    });

    expect(view.badges).toEqual([{ tone: "neutral", label: "Paused" }]);
    expect(view.fundingLabel).toBe("Funded by Travel · $200.00 / mo");
    expect(view.forecastLabel).toBe(
      "No projection while paused. Its bucket keeps its monthly amount.",
    );
  });

  it("paused with no bucket does not mention one", () => {
    const view = card({
      status: "paused",
      fundingBuckets: [],
      forecast: { status: "unavailable", reason: "paused" },
    });

    expect(view.fundingLabel).toBe("No funding source");
    expect(view.forecastLabel).toBe("No projection while paused.");
  });

  it("debt: a starting balance, no progress bar, and no forecast", () => {
    const view = card({
      name: "Pay Off Card",
      goalType: "debt_payoff",
      amounts: {
        kind: "debt",
        startingBalanceCents: 340_000n,
        paidDownCents: 0n,
      },
      priority: 1,
      fundingBuckets: [
        {
          bucketId: DEBT_BUCKET,
          bucketName: "Debt Payments",
          bucketType: "debt",
          recurringCommittedCents: 25_000n,
        },
      ],
      forecast: { status: "unavailable", reason: "debt_requires_rate_history" },
    });

    expect(view).toMatchObject({
      kind: "debt",
      typeLabel: "Debt payoff",
      priorityLabel: "High priority",
      amountLabel: "Starting balance $3,400.00",
      progress: null,
      fundingLabel: "Funded by Debt Payments · $250.00 / mo",
      forecastLabel: DEBT_FORECAST_UNAVAILABLE,
      form: { goalAmount: "3400", progressAmount: "0" },
    });
    expect(view.badges).toEqual([
      { tone: "neutral", label: "Forecast unavailable" },
    ]);
  });

  it("debt with payments shows what was paid without implying a balance", () => {
    const view = card({
      goalType: "debt_payoff",
      amounts: {
        kind: "debt",
        startingBalanceCents: 340_000n,
        paidDownCents: 50_000n,
      },
      forecast: { status: "unavailable", reason: "debt_requires_rate_history" },
    });

    expect(view.amountLabel).toBe("$500.00 paid · Starting balance $3,400.00");
    expect(view.form.progressAmount).toBe("500");
  });
});

describe("buildGoalsViewModel — sections and funding choices", () => {
  it("separates open, completed, and archived goals", () => {
    const notActive: GoalForecast = {
      status: "unavailable",
      reason: "not_active",
    };
    const model = buildGoalsViewModel(
      [
        goal({ id: "a", name: "Active" }),
        goal({
          id: "p",
          name: "Paused",
          status: "paused",
          forecast: { status: "unavailable", reason: "paused" },
        }),
        goal({
          id: "c",
          name: "Done",
          status: "completed",
          forecast: notActive,
        }),
        goal({
          id: "x",
          name: "Dropped",
          status: "cancelled",
          forecast: notActive,
        }),
      ],
      plan,
    );

    expect(model.open.map((entry) => entry.name)).toEqual(["Active", "Paused"]);
    expect(model.completed.map((entry) => entry.name)).toEqual(["Done"]);
    expect(model.archived.map((entry) => entry.name)).toEqual(["Dropped"]);
    expect(model.completed[0]?.badges).toEqual([
      { tone: "success", label: "Completed" },
    ]);
    expect(model.archived[0]?.badges).toEqual([
      { tone: "neutral", label: "Archived" },
    ]);
    expect(model.completed[0]?.forecastLabel).toBeNull();
  });

  it("offers only buckets that can fund a goal, with what each funds today", () => {
    expect(buildGoalsViewModel([], plan).fundingOptions).toEqual([
      {
        id: TRAVEL_BUCKET,
        name: "Travel",
        bucketType: "savings",
        monthly: "$200.00",
        fundsGoalId: "11111111-1111-4111-8111-111111111111",
        fundsGoalName: "Trip",
      },
      {
        id: DEBT_BUCKET,
        name: "Debt Payments",
        bucketType: "debt",
        monthly: "$250.00",
        fundsGoalId: null,
        fundsGoalName: null,
      },
    ]);
  });
});

describe("describeForecast", () => {
  it("does not mention the target date when there is none", () => {
    expect(
      describeForecast(
        available({
          status: "off_track",
          projectedCompletionDate: "2028-01-13",
        }),
        null,
      ),
    ).toBe("Projected completion Jan 13, 2028.");
  });
});

describe("goal form helpers", () => {
  it("offers the usual types for a new goal", () => {
    expect(goalTypeOptions().map((option) => option.value)).toEqual([
      "emergency_fund",
      "debt_payoff",
      "sinking_fund",
      "future_purchase",
      "travel",
      "home_maintenance",
      "retirement",
      "custom",
    ]);
  });

  it("keeps an existing goal within its own kind", () => {
    const savings = goalTypeOptions("travel").map((option) => option.value);
    const debt = goalTypeOptions("debt_payoff").map((option) => option.value);

    expect(savings).toContain("travel");
    expect(savings).not.toContain("debt_payoff");
    expect(debt).toEqual(["debt_payoff", "promo_payoff"]);
  });

  it("maps stored priority ranks onto three tiers", () => {
    expect([0, 1, 2, 3, 100].map(priorityFromRank)).toEqual([
      "high",
      "high",
      "medium",
      "low",
      "low",
    ]);
  });

  it("starts a new goal unfunded with nothing saved", () => {
    expect(emptyGoalForm()).toMatchObject({
      id: null,
      progressAmount: "0",
      fundingBucketId: null,
    });
  });
});

describe("describeRequiredMonthly", () => {
  it("sets what is needed beside what the bucket gives now", () => {
    expect(
      describeRequiredMonthly(
        {
          status: "required",
          requiredMonthlyCents: 13_637n,
          months: 11,
          remainingCents: 150_000n,
        },
        20_000n,
      ),
    ).toBe(
      "To reach the target date: $136.37 / mo for 11 months. Its bucket gives $200.00 / mo now.",
    );
  });

  it("says when no bucket funds the goal yet", () => {
    expect(
      describeRequiredMonthly(
        {
          status: "required",
          requiredMonthlyCents: 5_000n,
          months: 1,
          remainingCents: 5_000n,
        },
        null,
      ),
    ).toBe(
      "To reach the target date: $50.00 / mo for 1 month. No bucket funds it yet.",
    );
  });

  it("explains a passed or imminent target date instead of a monthly amount", () => {
    expect(
      describeRequiredMonthly(
        { status: "target_date_passed", remainingCents: 10_000n },
        null,
      ),
    ).toBe("The target date has passed with $100.00 still to fund.");
    expect(
      describeRequiredMonthly(
        { status: "due_within_a_month", remainingCents: 10_000n },
        null,
      ),
    ).toBe(
      "$100.00 is still needed, and the target date is less than a month away.",
    );
  });

  it("says nothing when funded, without a target date, or for a debt goal", () => {
    expect(describeRequiredMonthly({ status: "funded" }, 1n)).toBeNull();
    expect(
      describeRequiredMonthly(
        { status: "no_target_date", remainingCents: 1n },
        1n,
      ),
    ).toBeNull();
    expect(describeRequiredMonthly(null, 1n)).toBeNull();
  });

  it("adds its assumption to the card only when it shows an amount", () => {
    const withAmount = card({
      requiredMonthly: {
        status: "required",
        requiredMonthlyCents: 13_637n,
        months: 11,
        remainingCents: 150_000n,
      },
    });
    expect(withAmount.assumptions).toContain(REQUIRED_MONTHLY_ASSUMPTION);
    expect(card().assumptions).not.toContain(REQUIRED_MONTHLY_ASSUMPTION);
  });
});
