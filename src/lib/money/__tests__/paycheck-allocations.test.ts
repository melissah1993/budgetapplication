import { describe, expect, it } from "vitest";
import { validatePaycheckAllocations } from "@/lib/money/paycheck-allocations";

describe("validatePaycheckAllocations", () => {
  it("flags over-allocation", () => {
    const result = validatePaycheckAllocations({
      paycheckId: "11111111-1111-1111-1111-111111111111",
      paycheckAmountCents: 100_000,
      allocations: [
        { label: "Rent", amountCents: 80_000 },
        { label: "Utilities", amountCents: 30_000 },
      ],
    });

    expect(result.isValid).toBe(false);
    expect(result.remainingCents).toBe(-10_000);
  });
});
