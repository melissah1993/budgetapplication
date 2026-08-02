import { daysBetweenIsoDates } from "@/lib/dates/utc";

export interface DebtStrategyDebt {
  id: string;
  name: string;
  balanceCents: bigint;
  aprBasisPoints: number;
  minimumPaymentCents: bigint;
  /** Deferred-interest promotion still open on this debt, if any. */
  hasDeferredInterestPromotion?: boolean;
  promotionExpiresOn?: string;
}

export interface DebtStrategyInput {
  debts: DebtStrategyDebt[];
  extraPaymentCents: bigint;
  /**
   * Explicit "as of" date so ranking stays deterministic and framework-independent
   * (domain functions must not read the wall clock). Only promotion-first uses it.
   */
  asOfDate: string;
}

export interface DebtRecommendation {
  debtId: string;
  debtName: string;
  rank: number;
  strategy: string;
  reason: string;
  /** The full extra-payment pool goes to the top-ranked debt; others get 0. */
  recommendedExtraPaymentCents: bigint;
}

export interface DebtStrategy {
  name: string;
  rank(input: DebtStrategyInput): DebtRecommendation[];
}

function formatApr(basisPoints: number): string {
  return (basisPoints / 100).toFixed(2);
}

function toRecommendations(
  strategyName: string,
  orderedDebts: DebtStrategyDebt[],
  extraPaymentCents: bigint,
  reason: (debt: DebtStrategyDebt, index: number) => string,
): DebtRecommendation[] {
  return orderedDebts.map((debt, index) => ({
    debtId: debt.id,
    debtName: debt.name,
    rank: index + 1,
    strategy: strategyName,
    reason: reason(debt, index),
    recommendedExtraPaymentCents: index === 0 ? extraPaymentCents : 0n,
  }));
}

/** Highest APR first — minimizes total interest paid. */
export const avalancheStrategy: DebtStrategy = {
  name: "avalanche",
  rank(input) {
    const ordered = [...input.debts].sort(
      (a, b) => b.aprBasisPoints - a.aprBasisPoints,
    );
    return toRecommendations(
      "avalanche",
      ordered,
      input.extraPaymentCents,
      (debt) =>
        `Ranked by APR descending: ${formatApr(debt.aprBasisPoints)}% APR.`,
    );
  },
};

/** Smallest balance first — motivational quick wins. */
export const snowballStrategy: DebtStrategy = {
  name: "snowball",
  rank(input) {
    const ordered = [...input.debts].sort((a, b) =>
      Number(a.balanceCents - b.balanceCents),
    );
    return toRecommendations(
      "snowball",
      ordered,
      input.extraPaymentCents,
      () =>
        `Ranked by balance ascending: smallest remaining balances are eliminated first for momentum.`,
    );
  },
};

const HYBRID_APR_TIE_THRESHOLD_BASIS_POINTS = 100;

/**
 * APR descending, except debts within ~1% APR of each other are reordered by
 * balance ascending — a much smaller balance can be recommended earlier even
 * with slightly lower APR (docs/rules.md).
 */
export const hybridStrategy: DebtStrategy = {
  name: "hybrid",
  rank(input) {
    const ordered = [...input.debts].sort((a, b) => {
      const aprDiff = b.aprBasisPoints - a.aprBasisPoints;
      if (Math.abs(aprDiff) <= HYBRID_APR_TIE_THRESHOLD_BASIS_POINTS) {
        return Number(a.balanceCents - b.balanceCents);
      }
      return aprDiff;
    });
    return toRecommendations(
      "hybrid",
      ordered,
      input.extraPaymentCents,
      (debt) => {
        const near = ordered.filter(
          (other) =>
            other.id !== debt.id &&
            Math.abs(other.aprBasisPoints - debt.aprBasisPoints) <=
              HYBRID_APR_TIE_THRESHOLD_BASIS_POINTS,
        );
        return near.length > 0
          ? `APR (${formatApr(debt.aprBasisPoints)}%) is within 1% of ${near.length} other balance(s); smaller balance broke the tie.`
          : `Ranked by APR descending: ${formatApr(debt.aprBasisPoints)}% APR.`;
      },
    );
  },
};

/**
 * Deferred-interest promotions expiring soonest are prioritized ahead of APR
 * ordering, since missing the deadline triggers retroactive interest
 * (docs/rules.md, docs/financial-domain.md). Non-promotional debts fall back
 * to avalanche ordering.
 */
export const promotionFirstStrategy: DebtStrategy = {
  name: "promotion-first",
  rank(input) {
    const daysUntilExpiration = (debt: DebtStrategyDebt): number =>
      debt.hasDeferredInterestPromotion && debt.promotionExpiresOn
        ? daysBetweenIsoDates(input.asOfDate, debt.promotionExpiresOn)
        : Number.POSITIVE_INFINITY;

    const ordered = [...input.debts].sort((a, b) => {
      const aDays = daysUntilExpiration(a);
      const bDays = daysUntilExpiration(b);
      if (aDays !== bDays) {
        return aDays - bDays;
      }
      return b.aprBasisPoints - a.aprBasisPoints;
    });

    return toRecommendations(
      "promotion-first",
      ordered,
      input.extraPaymentCents,
      (debt) => {
        const days = daysUntilExpiration(debt);
        return Number.isFinite(days)
          ? `Deferred-interest promotion expires in ${days} day(s) — prioritized ahead of APR ordering to avoid retroactive interest.`
          : `No promotion deadline; ranked by APR (avalanche) among remaining debts.`;
      },
    );
  },
};

/**
 * Prioritizes whichever debt is closest to being eliminated at its current
 * minimum payment, releasing that monthly minimum back into cash flow
 * soonest (docs/rules.md: recommendations must use cash-flow impact).
 */
export const cashFlowFirstStrategy: DebtStrategy = {
  name: "cash-flow-first",
  rank(input) {
    const monthsToPayoff = (debt: DebtStrategyDebt): number =>
      debt.minimumPaymentCents > 0n
        ? Number(debt.balanceCents) / Number(debt.minimumPaymentCents)
        : Number.POSITIVE_INFINITY;

    const ordered = [...input.debts].sort(
      (a, b) => monthsToPayoff(a) - monthsToPayoff(b),
    );
    return toRecommendations(
      "cash-flow-first",
      ordered,
      input.extraPaymentCents,
      (debt) =>
        `At the current minimum payment this balance is closest to elimination (~${monthsToPayoff(debt).toFixed(1)} months), releasing its minimum payment back into cash flow soonest.`,
    );
  },
};

/**
 * User-supplied priority order. Debts not listed fall back to avalanche
 * ordering, appended after the listed debts.
 */
export function createUserDefinedStrategy(
  orderedDebtIds: string[],
): DebtStrategy {
  return {
    name: "user-defined",
    rank(input) {
      const priorityIndex = new Map(
        orderedDebtIds.map((id, index) => [id, index]),
      );
      const listed = input.debts
        .filter((debt) => priorityIndex.has(debt.id))
        .sort(
          (a, b) => priorityIndex.get(a.id)! - priorityIndex.get(b.id)!,
        );
      const unlisted = input.debts
        .filter((debt) => !priorityIndex.has(debt.id))
        .sort((a, b) => b.aprBasisPoints - a.aprBasisPoints);

      return toRecommendations(
        "user-defined",
        [...listed, ...unlisted],
        input.extraPaymentCents,
        (debt) =>
          priorityIndex.has(debt.id)
            ? `Ranked per user-defined priority order.`
            : `Not in the user-defined list; falls back to avalanche (APR) ordering.`,
      );
    },
  };
}

export const DEBT_STRATEGIES: Record<string, DebtStrategy> = {
  avalanche: avalancheStrategy,
  snowball: snowballStrategy,
  hybrid: hybridStrategy,
  "promotion-first": promotionFirstStrategy,
  "cash-flow-first": cashFlowFirstStrategy,
};
