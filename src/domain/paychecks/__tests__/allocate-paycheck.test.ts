import { describe, expect, it } from "vitest";
import { validatePaycheckAllocations } from "@/domain/paychecks/allocate-paycheck";

describe("validatePaycheckAllocations", () => {
  it("flags over-allocation", () => {
    const result = validatePaycheckAllocations({
      paycheckId: "11111111-1111-1111-1111-111111111111",
      paycheckAmountCents: 100_000n,
      allocations: [
        { label: "Rent", amountCents: 80_000n },
        { label: "Utilities", amountCents: 30_000n },
      ],
    });

    expect(result.isValid).toBe(false);
    expect(result.remainingCents).toBe(-10_000n);
  });
});
