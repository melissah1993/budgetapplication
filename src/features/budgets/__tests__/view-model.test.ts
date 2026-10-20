import { describe, expect, it } from "vitest";
import { bucketTypeOptions, buildBudgetsViewModel } from "@/features/budgets";
import type { BudgetPlan, PlanBucket } from "@/types/finance";

function bucket(overrides: Partial<PlanBucket> & { id: string }): PlanBucket {
  return {
    name: "Bucket",
    bucketType: "essential",
    plannedCents: 0n,
    capType: "none",
    fundedGoal: null,
    ...overrides,
  };
}

/** Synthetic plan; amounts are illustrative only. */
const plan: BudgetPlan = {
  monthStartsOn: "2026-10-01",
  buckets: [
    bucket({
      id: "b-housing",
      name: "Housing",
      bucketType: "essential",
      plannedCents: 180_000n,
      capType: "hard",
    }),
    bucket({
      id: "b-debt",
      name: "Debt Payments",
      bucketType: "debt",
      plannedCents: 25_000n,
    }),
    bucket({
      id: "b-dining",
      name: "Dining",
      bucketType: "discretionary",
      plannedCents: 30_050n,
      capType: "soft",
    }),
    bucket({
      id: "b-travel",
      name: "Travel",
      bucketType: "savings",
      plannedCents: 20_000n,
      fundedGoal: { id: "g-trip", name: "Trip" },
    }),
    bucket({
      id: "b-sinking",
      name: "Sinking Funds",
      bucketType: "goal",
      plannedCents: 0n,
    }),
  ],
  totalPlannedCents: 255_050n,
  archived: [
    {
      id: "b-old",
      name: "Old hobby",
      bucketType: "discretionary",
      archivedAt: "2026-09-20T15:04:05.000Z",
    },
  ],
};

describe("buildBudgetsViewModel", () => {
  it("labels the month and formats the total", () => {
    const model = buildBudgetsViewModel(plan);

    expect(model.monthLabel).toBe("October 2026");
    expect(model.totalPlanned).toBe("$2,550.50");
  });

  it("groups buckets by purpose in a fixed order, keeping their own order", () => {
    const model = buildBudgetsViewModel(plan);

    expect(
      model.groups.map((group) => [
        group.label,
        group.buckets.map((entry) => entry.name),
      ]),
    ).toEqual([
      ["Spending", ["Housing", "Dining"]],
      ["Savings", ["Travel", "Sinking Funds"]],
      ["Debt", ["Debt Payments"]],
    ]);
  });

  it("separates purpose from spending classification", () => {
    const byName = new Map(
      buildBudgetsViewModel(plan)
        .groups.flatMap((group) => group.buckets)
        .map((entry) => [entry.name, entry]),
    );

    expect(byName.get("Housing")).toMatchObject({
      purpose: "spending",
      classificationLabel: "Essential",
    });
    expect(byName.get("Dining")).toMatchObject({
      purpose: "spending",
      classificationLabel: "Discretionary",
    });
    // Savings and debt buckets have no essential/discretionary classification.
    expect(byName.get("Travel")).toMatchObject({
      purpose: "savings",
      classificationLabel: null,
    });
    expect(byName.get("Sinking Funds")?.purpose).toBe("savings");
    expect(byName.get("Debt Payments")).toMatchObject({
      purpose: "debt",
      classificationLabel: null,
    });
  });

  it("gives each bucket a display amount and an editable amount", () => {
    const dining = buildBudgetsViewModel(plan)
      .groups.flatMap((group) => group.buckets)
      .find((entry) => entry.name === "Dining");

    expect(dining).toMatchObject({
      planned: "$300.50",
      plannedInput: "300.50",
      capType: "soft",
      capLabel: "Soft limit",
    });
  });

  it("carries the funded goal through", () => {
    const travel = buildBudgetsViewModel(plan)
      .groups.flatMap((group) => group.buckets)
      .find((entry) => entry.name === "Travel");

    expect(travel?.fundedGoal).toEqual({ id: "g-trip", name: "Trip" });
  });

  it("omits a purpose that has no buckets", () => {
    const model = buildBudgetsViewModel({
      ...plan,
      buckets: plan.buckets.filter((entry) => entry.bucketType === "debt"),
    });

    expect(model.groups.map((group) => group.purpose)).toEqual(["debt"]);
  });

  it("lists archived buckets with the date they were archived", () => {
    expect(buildBudgetsViewModel(plan).archived).toEqual([
      {
        id: "b-old",
        name: "Old hobby",
        typeLabel: "Discretionary spending",
        archivedOn: "Sep 20, 2026",
      },
    ]);
  });
});

describe("bucketTypeOptions", () => {
  it("offers the four types a user chooses between", () => {
    expect(bucketTypeOptions().map((option) => option.value)).toEqual([
      "essential",
      "discretionary",
      "savings",
      "debt",
    ]);
  });

  it("keeps an existing bucket's unusual type selectable", () => {
    expect(bucketTypeOptions("goal").map((option) => option.value)).toContain(
      "goal",
    );
  });

  it("does not duplicate a usual type", () => {
    expect(bucketTypeOptions("debt")).toHaveLength(4);
  });
});
