import { describe, expect, it } from "vitest";
import { separateDebtPayments } from "@/domain/debt/debt-payments";

describe("separateDebtPayments", () => {
  it("splits minimum and extra portions", () => {
    const split = separateDebtPayments({
      totalPaymentCents: 15_000n,
      minimumPaymentCents: 5_000n,
    });

    expect(split.minimumCents).toBe(5_000n);
    expect(split.extraCents).toBe(10_000n);
  });
});
