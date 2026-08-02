import { describe, expect, it } from "vitest";
import { calculateSavingsRate } from "@/lib/money/savings-rate";

describe("calculateSavingsRate", () => {
  it("returns basis points projection", () => {
    const result = calculateSavingsRate({
      savingsCents: 20_000,
      incomeCents: 200_000,
    });

    expect(result.rateBasisPoints).toBe(1000);
    expect(result.projectionLabel).toContain("Projected");
  });
});
