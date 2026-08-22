import { describe, expect, it } from "vitest";
import { projectNonDebtGoalTrajectory } from "@/domain/goals/goal-trajectory";

const base = {
  targetCents: 120_000n,
  currentCents: 20_000n,
  recurringCommittedCents: 20_000n,
  asOfDate: "2026-08-22",
};

describe("projectNonDebtGoalTrajectory", () => {
  it("projects completion from remaining balance and monthly commitment", () => {
    const result = projectNonDebtGoalTrajectory({
      ...base,
      targetDate: "2027-02-01",
    });

    expect(result.status).toBe("on_track");
    expect(result.remainingCents).toBe(100_000n);
    expect(result.monthsRemaining).toBe(5);
    expect(result.projectedCompletionDate).toBe("2027-01-22");
    expect(result.assumptions.some((line) => /projection/i.test(line))).toBe(
      true,
    );
  });

  it("marks a goal off track when the projection misses the target date", () => {
    const result = projectNonDebtGoalTrajectory({
      ...base,
      targetDate: "2026-10-01",
    });

    expect(result.status).toBe("off_track");
    expect(result.projectedCompletionDate).toBe("2027-01-22");
  });

  it("treats a fully funded goal as funded without needing a contribution", () => {
    const result = projectNonDebtGoalTrajectory({
      ...base,
      currentCents: 120_000n,
      recurringCommittedCents: 0n,
      targetDate: "2026-09-01",
    });

    expect(result.status).toBe("funded");
    expect(result.remainingCents).toBe(0n);
    expect(result.monthsRemaining).toBe(0);
    expect(result.projectedCompletionDate).toBe("2026-08-22");
  });

  it("cannot project a date when there is remaining balance but no commitment", () => {
    const result = projectNonDebtGoalTrajectory({
      ...base,
      recurringCommittedCents: 0n,
      targetDate: "2027-01-01",
    });

    expect(result.status).toBe("off_track");
    expect(result.projectedCompletionDate).toBeNull();
    expect(result.monthsRemaining).toBeNull();
  });

  it("rounds partial months up so the last contribution covers the remainder", () => {
    const result = projectNonDebtGoalTrajectory({
      targetCents: 100_000n,
      currentCents: 0n,
      recurringCommittedCents: 30_000n,
      asOfDate: "2026-01-31",
    });

    expect(result.monthsRemaining).toBe(4);
    expect(result.projectedCompletionDate).toBe("2026-05-31");
    expect(result.status).toBe("on_track");
  });

  it("clamps month addition to the last valid UTC day", () => {
    const result = projectNonDebtGoalTrajectory({
      targetCents: 10_000n,
      currentCents: 0n,
      recurringCommittedCents: 10_000n,
      asOfDate: "2026-01-31",
    });

    expect(result.projectedCompletionDate).toBe("2026-02-28");
  });

  it("does not persist or invent a stored forecast field — only derived status", () => {
    const result = projectNonDebtGoalTrajectory(base);
    expect(result).not.toHaveProperty("id");
    expect(Object.keys(result).sort()).toEqual(
      [
        "assumptions",
        "monthsRemaining",
        "projectedCompletionDate",
        "recurringCommittedCents",
        "remainingCents",
        "status",
      ].sort(),
    );
  });
});
