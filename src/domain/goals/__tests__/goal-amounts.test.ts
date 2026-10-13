import { describe, expect, it } from "vitest";
import {
  DEBT_PURPOSE_GOAL_TYPES,
  SAVINGS_PURPOSE_GOAL_TYPES,
} from "@/domain/goals/bucket-goal-compatibility";
import {
  interpretStoredGoalAmounts,
  toStoredGoalAmounts,
} from "@/domain/goals/goal-amounts";

const stored = { targetCents: 340_000n, currentCents: 50_000n };

describe("interpretStoredGoalAmounts", () => {
  it.each(SAVINGS_PURPOSE_GOAL_TYPES)(
    "reads a %s goal as an amount to accumulate",
    (goalType) => {
      expect(interpretStoredGoalAmounts(goalType, stored)).toEqual({
        kind: "savings",
        targetCents: 340_000n,
        fundedCents: 50_000n,
      });
    },
  );

  it.each(DEBT_PURPOSE_GOAL_TYPES)(
    "reads a %s goal as a balance to eliminate",
    (goalType) => {
      expect(interpretStoredGoalAmounts(goalType, stored)).toEqual({
        kind: "debt",
        startingBalanceCents: 340_000n,
        paidDownCents: 50_000n,
      });
    },
  );

  it("never exposes a debt balance under a savings name", () => {
    const amounts = interpretStoredGoalAmounts("debt_payoff", stored);

    expect(amounts).not.toHaveProperty("targetCents");
    expect(amounts).not.toHaveProperty("fundedCents");
  });
});

describe("toStoredGoalAmounts", () => {
  it.each(["travel", "debt_payoff"] as const)(
    "round-trips a %s goal",
    (goalType) => {
      expect(
        toStoredGoalAmounts(interpretStoredGoalAmounts(goalType, stored)),
      ).toEqual(stored);
    },
  );

  it("stores a new debt goal with nothing paid down yet", () => {
    expect(
      toStoredGoalAmounts({
        kind: "debt",
        startingBalanceCents: 340_000n,
        paidDownCents: 0n,
      }),
    ).toEqual({ targetCents: 340_000n, currentCents: 0n });
  });
});
