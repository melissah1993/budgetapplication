import { describe, expect, it } from "vitest";
import { formatGoalTrajectory } from "@/features/goals/trajectory-display";
import type { GoalTrajectory } from "@/types/finance";

function trajectory(patch: Partial<GoalTrajectory> = {}): GoalTrajectory {
  return {
    status: "on_track",
    projectedCompletionDate: "2046-08-23",
    monthsRemaining: 240,
    remainingCents: 4_800_000n,
    recurringCommittedCents: 20_000n,
    assumptions: [],
    ...patch,
  };
}

describe("formatGoalTrajectory", () => {
  it("renders the projected date in the same human-readable form everywhere", () => {
    expect(formatGoalTrajectory(trajectory())).toBe(
      "Projected Aug 23, 2046 · On track",
    );
  });

  it("labels each trajectory status", () => {
    expect(formatGoalTrajectory(trajectory({ status: "funded" }))).toContain(
      "Funded",
    );
    expect(formatGoalTrajectory(trajectory({ status: "off_track" }))).toContain(
      "Off track",
    );
  });

  it("falls back to a status-only label when there is no projected date", () => {
    expect(
      formatGoalTrajectory(
        trajectory({ projectedCompletionDate: null, monthsRemaining: null }),
      ),
    ).toBe("On track · projection");
  });

  it("returns null for a goal with no trajectory", () => {
    // Debt-purpose goals carry no forecast until rate history ships.
    expect(formatGoalTrajectory(null)).toBeNull();
  });
});
