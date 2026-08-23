import { describe, it, expect } from "vitest";
import {
  STARTER_BUCKETS,
  STARTER_GOALS,
  buildInitialState,
  compatibleFundingBuckets,
} from "../setup-types";

/**
 * The wizard ships with starter buckets and starter goals. Bucket-goal funding
 * requires a *selected* bucket whose type is compatible with the goal's
 * purpose, so starter data that offers no such bucket leaves the funding
 * dropdown empty with no explanation — which is what shipped: zero `debt`
 * buckets, zero `goal` buckets, and the sole `savings` bucket unselected.
 */
describe("starter plan funding coverage", () => {
  it("offers at least one selected savings bucket", () => {
    const fundable = STARTER_BUCKETS.filter(
      (b) => b.selected && b.type === "savings",
    );
    expect(fundable.length).toBeGreaterThan(0);
  });

  it("offers at least one selected debt bucket", () => {
    const fundable = STARTER_BUCKETS.filter(
      (b) => b.selected && b.type === "debt",
    );
    expect(fundable.length).toBeGreaterThan(0);
  });

  it("gives every starter goal at least one compatible funding bucket", () => {
    const { buckets, goals } = buildInitialState();

    for (const goal of goals) {
      const options = compatibleFundingBuckets(goal.type, buckets);
      expect(
        options.length,
        `starter goal "${goal.name}" (${goal.type}) has no compatible funding bucket`,
      ).toBeGreaterThan(0);
    }
  });

  it("has enough distinct buckets that starter goals need not share one", () => {
    // A bucket funds at most one goal (data-model.md, bucket-goal funding), so
    // two starter goals of the same purpose need two compatible buckets.
    const { buckets } = buildInitialState();
    const savingsGoals = STARTER_GOALS.filter(
      (g) => g.type !== "debt_payoff",
    ).length;
    const savingsBuckets = buckets.filter(
      (b) => b.selected && b.type === "savings",
    ).length;

    expect(savingsBuckets).toBeGreaterThanOrEqual(savingsGoals);
  });
});
