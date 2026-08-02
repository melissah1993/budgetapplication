import { describe, expect, it } from "vitest";
import { separateDebtPayments } from "@/lib/money/debt-payments";

describe("separateDebtPayments", () => {
  it("splits minimum and extra portions", () => {
    const split = separateDebtPayments({
      totalPaymentCents: 15_000,
      minimumPaymentCents: 5_000,
    });

    expect(split.minimumCents).toBe(5_000);
    expect(split.extraCents).toBe(10_000);
  });
});
