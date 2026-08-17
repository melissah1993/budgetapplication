import { addDays, formatUtcDate, parseUtcDate } from "@/lib/dates/utc";
import { payoffProjectionInputSchema } from "@/lib/validation/finance";
import type { AprRatePoint, MoneyCents } from "@/types/finance";
import { DEBT_STRATEGIES } from "./rank-debts";
import type { DebtRecommendation, DebtStrategyInput } from "./rank-debts";

export type { DebtRecommendation, DebtStrategyInput } from "./rank-debts";

export const DEFAULT_PAYOFF_MAX_PERIODS = 1200;
const DAYS_PER_YEAR = 365n;
const BASIS_POINTS_PER_UNIT = 10_000n;

export interface PayoffProjectionInput {
  balanceCents: MoneyCents;
  currentAprBasisPoints: number;
  aprHistory: AprRatePoint[];
  paymentCentsPerPeriod: MoneyCents;
  periodDays: number;
  asOfDate: string;
  maxPeriods?: number;
}

export interface PayoffProjection {
  paidOff: boolean;
  projectedPayoffDate: string | null;
  totalInterestCents: MoneyCents;
  periods: number;
  inputs: PayoffProjectionInput;
  assumptions: string[];
}

/**
 * APR in force on `asOfDate`: the latest history point whose effective date
 * is on or before as-of, otherwise the debt's current APR.
 */
export function aprBasisPointsOnDate(
  asOfDate: string,
  currentAprBasisPoints: number,
  aprHistory: AprRatePoint[],
): number {
  const applicable = aprHistory
    .filter((point) => point.effectiveAt.slice(0, 10) <= asOfDate)
    .sort((a, b) => a.effectiveAt.localeCompare(b.effectiveAt));
  return applicable.at(-1)?.aprBasisPoints ?? currentAprBasisPoints;
}

/**
 * Simple daily interest for one funding period, rounded half-up to cents.
 * I = P * (aprBp / 10000) * (periodDays / 365)
 */
export function periodInterestCents(
  balanceCents: MoneyCents,
  aprBasisPoints: number,
  periodDays: number,
): MoneyCents {
  if (balanceCents <= 0n || aprBasisPoints <= 0 || periodDays <= 0) {
    return 0n;
  }
  const numerator = balanceCents * BigInt(aprBasisPoints) * BigInt(periodDays);
  const denominator = BASIS_POINTS_PER_UNIT * DAYS_PER_YEAR;
  return (numerator + denominator / 2n) / denominator;
}

function payoffAssumptions(input: PayoffProjectionInput): string[] {
  return [
    "Interest is simple daily interest on a 365-day year, rounded half-up to integer cents.",
    "Each period accrues interest at the APR in force on that period's start date, then applies the payment.",
    "APR on a date is the latest debt_rate_history point on or before that date; if none, the debt's current APR is used.",
    `Funding period is ${input.periodDays} day(s) per payment of the stated rate.`,
    `Simulation stops after ${input.maxPeriods ?? DEFAULT_PAYOFF_MAX_PERIODS} periods if the balance has not reached zero.`,
  ];
}

/**
 * Minimal amortization from an explicit as-of date, payment rate, and APR
 * history. Goal forecasts must call this rather than reimplementing interest
 * math so debt and goal views stay identical for the same debt.
 */
export function projectDebtPayoff(
  input: PayoffProjectionInput,
): PayoffProjection {
  payoffProjectionInputSchema.parse(input);

  const maxPeriods = input.maxPeriods ?? DEFAULT_PAYOFF_MAX_PERIODS;
  const assumptions = payoffAssumptions({ ...input, maxPeriods });
  const resultBase = { inputs: { ...input, maxPeriods }, assumptions };

  if (input.balanceCents === 0n) {
    return {
      ...resultBase,
      paidOff: true,
      projectedPayoffDate: input.asOfDate,
      totalInterestCents: 0n,
      periods: 0,
    };
  }

  if (input.paymentCentsPerPeriod <= 0n) {
    return {
      ...resultBase,
      paidOff: false,
      projectedPayoffDate: null,
      totalInterestCents: 0n,
      periods: 0,
    };
  }

  let balance = input.balanceCents;
  let totalInterest = 0n;
  let cursor = parseUtcDate(input.asOfDate);
  let periods = 0;

  while (balance > 0n && periods < maxPeriods) {
    const asOf = formatUtcDate(cursor);
    const apr = aprBasisPointsOnDate(
      asOf,
      input.currentAprBasisPoints,
      input.aprHistory,
    );
    const interest = periodInterestCents(balance, apr, input.periodDays);

    if (input.paymentCentsPerPeriod <= interest) {
      return {
        ...resultBase,
        paidOff: false,
        projectedPayoffDate: null,
        totalInterestCents: totalInterest + interest,
        periods: periods + 1,
      };
    }

    totalInterest += interest;
    const remaining = balance + interest - input.paymentCentsPerPeriod;
    balance = remaining > 0n ? remaining : 0n;
    cursor = addDays(cursor, input.periodDays);
    periods += 1;
  }

  const paidOff = balance === 0n;
  return {
    ...resultBase,
    paidOff,
    projectedPayoffDate: paidOff ? formatUtcDate(cursor) : null,
    totalInterestCents: totalInterest,
    periods,
  };
}

/**
 * Recommends where to direct the next extra debt payment. Delegates to the
 * pluggable strategy registry in rank-debts.ts rather than hard-coding one
 * ordering (docs/architecture.md, docs/rules.md).
 */
export function recommendNextDebtPayment(
  input: DebtStrategyInput,
  strategyName: keyof typeof DEBT_STRATEGIES = "avalanche",
): DebtRecommendation | null {
  if (input.debts.length === 0 || input.extraPaymentCents <= 0n) {
    return null;
  }

  const strategy = DEBT_STRATEGIES[strategyName];
  const [topRecommendation] = strategy.rank(input);
  return topRecommendation ?? null;
}
