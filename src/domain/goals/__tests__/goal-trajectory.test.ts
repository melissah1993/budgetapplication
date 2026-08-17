import { describe, expect, it } from "vitest";
import { calculateGoalTrajectory } from "@/domain/goals/goal-trajectory";
import { projectDebtPayoff } from "@/domain/debt/debt-optimizer";
import type { GoalTrajectoryInput } from "@/types/finance";

const asOfDate = "2026-08-16";

function savingsInput(
  overrides: Partial<GoalTrajectoryInput> = {},
): GoalTrajectoryInput {
  return {
    goalId: "goal-savings",
    goalType: "emergency_fund",
    targetCents: 120_000n,
    currentFundedCents: 20_000n,
    targetDate: "2026-12-01",
    fundingRateCentsPerPeriod: 20_000n,
    periodDays: 14,
    asOfDate,
    ...overrides,
  };
}

function debtInput(
  overrides: Partial<GoalTrajectoryInput> = {},
): GoalTrajectoryInput {
  return {
    goalId: "goal-debt",
    goalType: "debt_payoff",
    targetCents: 100_000n,
    currentFundedCents: 0n,
    targetDate: "2027-06-12",
    fundingRateCentsPerPeriod: 10_000n,
    periodDays: 30,
    asOfDate,
    debt: {
      balanceCents: 100_000n,
      currentAprBasisPoints: 0,
      aprHistory: [],
    },
    ...overrides,
  };
}

describe("calculateGoalTrajectory", () => {
  it("marks a savings goal ahead when the current rate finishes more than one period early", () => {
    const result = calculateGoalTrajectory(savingsInput());

    expect(result.category).toBe("ahead");
    expect(result.gapToTargetCents).toBe(100_000n);
    expect(result.projectedCompletionDate).toBe("2026-10-25");
    expect(result.projectedPayoffDate).toBeNull();
    expect(result.totalInterestCents).toBeNull();
    expect(result.inputs.fundingRateCentsPerPeriod).toBe(20_000n);
    expect(result.assumptions.length).toBeGreaterThan(0);
  });

  it("marks a savings goal on_track when projection lands within one period of the target", () => {
    const result = calculateGoalTrajectory(
      savingsInput({
        currentFundedCents: 0n,
        targetCents: 40_000n,
        fundingRateCentsPerPeriod: 20_000n,
        targetDate: "2026-09-13",
      }),
    );

    expect(result.category).toBe("on_track");
    expect(result.projectedCompletionDate).toBe("2026-09-13");
  });

  it("marks a savings goal behind when the current rate finishes after the target date", () => {
    const result = calculateGoalTrajectory(
      savingsInput({
        fundingRateCentsPerPeriod: 5_000n,
        targetDate: "2026-09-01",
      }),
    );

    expect(result.category).toBe("behind");
    expect(result.projectedCompletionDate).not.toBeNull();
  });

  it("returns insufficient_data when the funding rate is missing", () => {
    const result = calculateGoalTrajectory(
      savingsInput({ fundingRateCentsPerPeriod: 0n }),
    );

    expect(result.category).toBe("insufficient_data");
    expect(result.projectedCompletionDate).toBeNull();
    expect(result.gapToTargetCents).toBe(100_000n);
  });

  it("returns insufficient_data when a debt goal has no linked debt", () => {
    const result = calculateGoalTrajectory(
      debtInput({ debt: undefined, goalType: "promo_payoff" }),
    );

    expect(result.category).toBe("insufficient_data");
    expect(result.totalInterestCents).toBeNull();
  });

  it("marks a debt goal at_risk when the payment cannot retire the balance", () => {
    const result = calculateGoalTrajectory(
      debtInput({
        fundingRateCentsPerPeriod: 100n,
        debt: {
          balanceCents: 500_000n,
          currentAprBasisPoints: 2499,
          aprHistory: [],
        },
      }),
    );

    expect(result.category).toBe("at_risk");
    expect(result.projectedPayoffDate).toBeNull();
  });

  it("uses debt-optimizer payoff date and interest for debt_payoff goals", () => {
    const input = debtInput({
      debt: {
        balanceCents: 100_000n,
        currentAprBasisPoints: 0,
        aprHistory: [
          { aprBasisPoints: 1200, effectiveAt: "2020-01-01T00:00:00.000Z" },
        ],
      },
    });

    const trajectory = calculateGoalTrajectory(input);
    const payoff = projectDebtPayoff({
      balanceCents: input.debt!.balanceCents,
      currentAprBasisPoints: input.debt!.currentAprBasisPoints,
      aprHistory: input.debt!.aprHistory,
      paymentCentsPerPeriod: input.fundingRateCentsPerPeriod,
      periodDays: input.periodDays,
      asOfDate: input.asOfDate,
    });

    expect(trajectory.projectedPayoffDate).toBe(payoff.projectedPayoffDate);
    expect(trajectory.projectedCompletionDate).toBe(payoff.projectedPayoffDate);
    expect(trajectory.totalInterestCents).toBe(payoff.totalInterestCents);
    expect(trajectory.gapToTargetCents).toBe(100_000n);
  });
});
