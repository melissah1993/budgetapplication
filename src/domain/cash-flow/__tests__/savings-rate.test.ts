import { describe, expect, it } from "vitest";
import { calculateSavingsRate } from "@/domain/cash-flow/savings-rate";

describe("calculateSavingsRate", () => {
  it("returns basis points projection", () => {
    const result = calculateSavingsRate({
      savingsCents: 20_000n,
      incomeCents: 200_000n,
    });

    expect(result.rateBasisPoints).toBe(1000);
    expect(result.projectionLabel).toContain("Projected");
  });
});
