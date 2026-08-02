import { describe, expect, it } from "vitest";
import { getPromotionalBalanceWarnings } from "@/lib/money/promotions";

describe("getPromotionalBalanceWarnings", () => {
  it("flags deferred-interest promotions nearing expiration", () => {
    const warnings = getPromotionalBalanceWarnings(
      [
        {
          id: "1",
          debtId: "d1",
          debtName: "Store Card",
          balanceCents: 30_000,
          expiresOn: "2026-08-10",
          isDeferredInterest: true,
        },
      ],
      "2026-08-02",
    );

    expect(warnings).toHaveLength(1);
    expect(warnings[0].severity).toBe("warning");
  });
});
