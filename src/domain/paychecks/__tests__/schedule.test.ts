import { describe, expect, it } from "vitest";
import { detectThreePaycheckMonth } from "@/domain/paychecks/schedule";

describe("detectThreePaycheckMonth", () => {
  it("detects three paychecks in a month for biweekly schedules", () => {
    const result = detectThreePaycheckMonth({
      anchorDate: "2026-01-02",
      year: 2026,
      month: 1,
    });

    expect(result.isThreePaycheckMonth).toBe(true);
    expect(result.paychecks.length).toBeGreaterThanOrEqual(3);
    expect(result.paychecks[2]?.isThirdPaycheck).toBe(true);
  });
});
