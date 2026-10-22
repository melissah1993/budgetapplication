import { describe, expect, it } from "vitest";
import { getPromotionalBalanceWarnings } from "@/domain/debt/promotions";
import { addDays, formatUtcDate, parseUtcDate } from "@/lib/dates/utc";
import type { PromotionalBalance } from "@/types/finance";

const AS_OF = "2026-08-02";

function promo(
  daysUntilExpiration: number,
  overrides: Partial<PromotionalBalance> = {},
): PromotionalBalance {
  return {
    id: String(daysUntilExpiration),
    debtId: "d1",
    debtName: "Store Card",
    balanceCents: 30_000n,
    expiresOn: formatUtcDate(addDays(parseUtcDate(AS_OF), daysUntilExpiration)),
    isDeferredInterest: true,
    ...overrides,
  };
}

describe("getPromotionalBalanceWarnings", () => {
  it("flags deferred interest at 90, 60, 30, 14, and 7 days", () => {
    const warnings = getPromotionalBalanceWarnings(
      [90, 60, 30, 14, 7].map((days) => promo(days)),
      AS_OF,
    );

    expect(warnings.map((warning) => warning.thresholdDays)).toEqual([
      7, 14, 30, 60, 90,
    ]);
    expect(warnings.map((warning) => warning.daysUntilExpiration)).toEqual([
      7, 14, 30, 60, 90,
    ]);
    expect(warnings.map((warning) => warning.severity)).toEqual([
      "critical",
      "warning",
      "warning",
      "info",
      "info",
    ]);
  });

  it("keeps the flag up between those marks", () => {
    const warnings = getPromotionalBalanceWarnings(
      [promo(45), promo(20), promo(8), promo(0), promo(-3, { id: "expired" })],
      AS_OF,
    );

    expect(
      warnings.map((warning) => [
        warning.daysUntilExpiration,
        warning.thresholdDays,
        warning.severity,
      ]),
    ).toEqual([
      [-3, 7, "critical"],
      [0, 7, "critical"],
      [8, 14, "warning"],
      [20, 30, "warning"],
      [45, 60, "info"],
    ]);
  });

  it("does not flag a balance outside 90 days, a non-deferred balance, or a zero balance", () => {
    const warnings = getPromotionalBalanceWarnings(
      [
        promo(91),
        promo(7, { isDeferredInterest: false, id: "ordinary" }),
        promo(7, { balanceCents: 0n, id: "paid" }),
      ],
      AS_OF,
    );

    expect(warnings).toEqual([]);
  });
});
