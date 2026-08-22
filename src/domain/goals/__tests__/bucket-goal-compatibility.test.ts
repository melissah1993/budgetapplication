import { describe, expect, it } from "vitest";
import {
  bucketGoalCompatibilityError,
  bucketMayFundGoal,
  isDebtPurposeGoalType,
  isSavingsPurposeGoalType,
} from "@/domain/goals/bucket-goal-compatibility";

describe("bucket-goal compatibility", () => {
  it("lets savings and goal buckets fund savings-purpose goals", () => {
    expect(bucketMayFundGoal("savings", "emergency_fund")).toBe(true);
    expect(bucketMayFundGoal("goal", "sinking_fund")).toBe(true);
    expect(bucketMayFundGoal("goal", "future_purchase")).toBe(true);
    expect(bucketMayFundGoal("savings", "travel")).toBe(true);
    expect(bucketMayFundGoal("savings", "home_maintenance")).toBe(true);
    expect(bucketMayFundGoal("goal", "investment")).toBe(true);
    expect(bucketMayFundGoal("savings", "retirement")).toBe(true);
    expect(bucketMayFundGoal("goal", "custom")).toBe(true);
  });

  it("lets debt buckets fund only debt-purpose goals", () => {
    expect(bucketMayFundGoal("debt", "debt_payoff")).toBe(true);
    expect(bucketMayFundGoal("debt", "promo_payoff")).toBe(true);
    expect(bucketMayFundGoal("debt", "emergency_fund")).toBe(false);
    expect(bucketGoalCompatibilityError("debt", "travel")).toMatch(/debt/i);
  });

  it("rejects essential and discretionary buckets linking to any goal", () => {
    expect(bucketMayFundGoal("essential", "emergency_fund")).toBe(false);
    expect(bucketMayFundGoal("discretionary", "custom")).toBe(false);
    expect(bucketMayFundGoal("essential", "debt_payoff")).toBe(false);
    expect(
      bucketGoalCompatibilityError("discretionary", "sinking_fund"),
    ).toMatch(/cannot fund a goal/i);
  });

  it("rejects savings/goal buckets linking to debt-purpose goals", () => {
    expect(bucketMayFundGoal("savings", "debt_payoff")).toBe(false);
    expect(bucketMayFundGoal("goal", "promo_payoff")).toBe(false);
  });

  it("classifies goal purposes for trajectory gating", () => {
    expect(isSavingsPurposeGoalType("emergency_fund")).toBe(true);
    expect(isDebtPurposeGoalType("promo_payoff")).toBe(true);
    expect(isDebtPurposeGoalType("travel")).toBe(false);
  });
});
