import { describe, expect, it } from "vitest";
import {
  avalancheStrategy,
  cashFlowFirstStrategy,
  createUserDefinedStrategy,
  hybridStrategy,
  promotionFirstStrategy,
  snowballStrategy,
} from "@/domain/debt/rank-debts";
import type { DebtStrategyInput } from "@/domain/debt/rank-debts";

const baseInput: DebtStrategyInput = {
  asOfDate: "2026-08-02",
  extraPaymentCents: 10_000n,
  debts: [
    {
      id: "low-apr",
      name: "Low APR",
      balanceCents: 100_000n,
      aprBasisPoints: 500,
      minimumPaymentCents: 2_500n,
    },
    {
      id: "high-apr",
      name: "High APR",
      balanceCents: 80_000n,
      aprBasisPoints: 2499,
      minimumPaymentCents: 2_000n,
    },
  ],
};

describe("avalancheStrategy", () => {
  it("ranks highest APR first", () => {
    const ranked = avalancheStrategy.rank(baseInput);
    expect(ranked.map((r) => r.debtId)).toEqual(["high-apr", "low-apr"]);
    expect(ranked[0].strategy).toBe("avalanche");
    expect(ranked[0].recommendedExtraPaymentCents).toBe(10_000n);
    expect(ranked[1].recommendedExtraPaymentCents).toBe(0n);
  });
});

describe("snowballStrategy", () => {
  it("ranks smallest balance first", () => {
    const ranked = snowballStrategy.rank(baseInput);
    expect(ranked.map((r) => r.debtId)).toEqual(["high-apr", "low-apr"]);
  });
});

describe("hybridStrategy", () => {
  it("breaks near-tied APRs by balance but keeps avalanche order otherwise", () => {
    const ranked = hybridStrategy.rank({
      asOfDate: "2026-08-02",
      extraPaymentCents: 10_000n,
      debts: [
        {
          id: "a",
          name: "A",
          balanceCents: 500_000n,
          aprBasisPoints: 2000,
          minimumPaymentCents: 10_000n,
        },
        {
          id: "b",
          name: "B",
          balanceCents: 100_000n,
          aprBasisPoints: 1950,
          minimumPaymentCents: 5_000n,
        },
        {
          id: "c",
          name: "C",
          balanceCents: 50_000n,
          aprBasisPoints: 1000,
          minimumPaymentCents: 2_000n,
        },
      ],
    });

    expect(ranked.map((r) => r.debtId)).toEqual(["b", "a", "c"]);
    expect(ranked[0].reason).toContain("within 1%");
  });
});

describe("promotionFirstStrategy", () => {
  it("prioritizes a soon-expiring deferred-interest promotion over higher APR", () => {
    const ranked = promotionFirstStrategy.rank({
      asOfDate: "2026-08-02",
      extraPaymentCents: 10_000n,
      debts: [
        {
          id: "no-promo",
          name: "No promo",
          balanceCents: 100_000n,
          aprBasisPoints: 2000,
          minimumPaymentCents: 2_500n,
        },
        {
          id: "expiring-promo",
          name: "Expiring promo",
          balanceCents: 80_000n,
          aprBasisPoints: 500,
          minimumPaymentCents: 2_000n,
          hasDeferredInterestPromotion: true,
          promotionExpiresOn: "2026-08-10",
        },
      ],
    });

    expect(ranked.map((r) => r.debtId)).toEqual([
      "expiring-promo",
      "no-promo",
    ]);
    expect(ranked[0].reason).toContain("promotion expires");
  });
});

describe("cashFlowFirstStrategy", () => {
  it("prioritizes the debt closest to payoff at its minimum payment", () => {
    const ranked = cashFlowFirstStrategy.rank({
      asOfDate: "2026-08-02",
      extraPaymentCents: 10_000n,
      debts: [
        {
          id: "slow",
          name: "Slow payoff",
          balanceCents: 100_000n,
          aprBasisPoints: 1500,
          minimumPaymentCents: 10_000n,
        },
        {
          id: "fast",
          name: "Fast payoff",
          balanceCents: 60_000n,
          aprBasisPoints: 1200,
          minimumPaymentCents: 30_000n,
        },
      ],
    });

    expect(ranked.map((r) => r.debtId)).toEqual(["fast", "slow"]);
  });
});

describe("createUserDefinedStrategy", () => {
  it("honors the user-supplied order and appends unlisted debts via avalanche fallback", () => {
    const strategy = createUserDefinedStrategy(["z", "x"]);
    const ranked = strategy.rank({
      asOfDate: "2026-08-02",
      extraPaymentCents: 10_000n,
      debts: [
        {
          id: "x",
          name: "X",
          balanceCents: 10_000n,
          aprBasisPoints: 100,
          minimumPaymentCents: 500n,
        },
        {
          id: "y",
          name: "Y",
          balanceCents: 10_000n,
          aprBasisPoints: 100,
          minimumPaymentCents: 500n,
        },
        {
          id: "z",
          name: "Z",
          balanceCents: 10_000n,
          aprBasisPoints: 100,
          minimumPaymentCents: 500n,
        },
      ],
    });

    expect(ranked.map((r) => r.debtId)).toEqual(["z", "x", "y"]);
    expect(ranked[2].reason).toContain("falls back to avalanche");
  });
});
