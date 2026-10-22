import { describe, expect, it } from "vitest";
import { buildDebtsViewModel } from "@/features/debts";
import type { PromotionRecord } from "@/server/repositories/debt-promotions-repository";
import type { DebtRecord } from "@/server/repositories/debts-repository";

function debt(overrides: Partial<DebtRecord> = {}): DebtRecord {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    name: "Store card",
    debtType: "revolving",
    balanceCents: 240_000n,
    minimumPaymentCents: 7_500n,
    storedAprBasisPoints: 1999,
    isActive: true,
    paidOn: null,
    accountId: null,
    rates: [{ effectiveOn: "2026-01-01", aprBasisPoints: 1999 }],
    ...overrides,
  };
}

describe("buildDebtsViewModel payoff", () => {
  it("projects an interest-aware payoff from the minimum", () => {
    const view = buildDebtsViewModel({
      debts: [debt()],
      accounts: [],
      today: "2026-10-22",
    });
    expect(view.debts[0]?.payoffLabel).toBe(
      "Estimated payoff in 47 months (September 2030), about $1,057.32 in interest, if the $75.00 payment and today's rate stay the same and there are no new charges.",
    );
  });

  it("does not invent a date when the payment misses the month's interest", () => {
    const view = buildDebtsViewModel({
      debts: [
        debt({
          balanceCents: 1_000_000n,
          storedAprBasisPoints: 2499,
          rates: [{ effectiveOn: "2026-01-01", aprBasisPoints: 2499 }],
          minimumPaymentCents: 2_500n,
        }),
      ],
      accounts: [],
      today: "2026-10-22",
    });
    expect(view.debts[0]?.payoffLabel).toContain("does not pay this debt off");
    expect(view.debts[0]?.payoffLabel).toContain("$208.25");
    expect(view.debts[0]?.payoffLabel).not.toMatch(/\d{4}/);
  });

  it("skips the projection once the balance is zero", () => {
    const view = buildDebtsViewModel({
      debts: [
        debt({
          balanceCents: 0n,
          minimumPaymentCents: 0n,
          paidOn: "2026-10-22",
        }),
      ],
      accounts: [],
      today: "2026-10-22",
    });
    expect(view.debts[0]?.payoffLabel).toBeNull();
    expect(view.debts[0]?.paid).toBe(true);
  });
});

describe("buildDebtsViewModel promotions", () => {
  const promotion: PromotionRecord = {
    id: "22222222-2222-4222-8222-222222222222",
    debtId: "11111111-1111-4111-8111-111111111111",
    balanceCents: 30_000n,
    expiresOn: "2026-12-06",
    isDeferredInterest: true,
  };

  it("flags a deferred-interest balance inside the 60-day mark", () => {
    const view = buildDebtsViewModel({
      debts: [debt()],
      accounts: [],
      promotions: [promotion],
      today: "2026-10-22",
    });
    const promo = view.debts[0]?.promotions[0];
    expect(promo?.warningLabel).toBe(
      "Deferred interest on $300.00 ends in 45 days, inside the 60-day warning, on Dec 6.",
    );
    expect(promo?.warningBadge).toBe("60-day warning");
    expect(promo?.warningStatus).toBe("info");
  });

  it("shows a non-deferred balance without a deadline warning", () => {
    const view = buildDebtsViewModel({
      debts: [debt()],
      accounts: [],
      promotions: [{ ...promotion, isDeferredInterest: false }],
      today: "2026-10-22",
    });
    const promo = view.debts[0]?.promotions[0];
    expect(promo?.warningLabel).toBeNull();
    expect(promo?.balanceLabel).toBe(
      "Promotional balance $300.00 through Dec 6",
    );
  });
});
