import { formatUtcDate, parseUtcDate } from "@/lib/dates/utc";

/** One hundred years. A longer projection is not a payoff date. */
export const PAYOFF_HORIZON_MONTHS = 1200;

const ASSUMPTIONS = [
  "Interest is charged before any of the payment reduces the balance.",
  "Monthly interest is the balance times the APR divided by 12, rounded to the nearest cent, with half a cent rounding up.",
  "The APR is the rate in force on the as-of date, and this estimate assumes that rate and the payment stay the same.",
  "No new charges are included.",
  "This is a projection, not a scheduled payoff.",
];

export interface PayoffInput {
  balanceCents: bigint;
  /** The rate in force, in basis points. */
  aprBasisPoints: number;
  paymentCents: bigint;
  /** YYYY-MM-DD. The estimate never reads the wall clock. */
  asOfDate: string;
}

export type PayoffEstimate =
  | { status: "paid"; assumptions: string[] }
  | {
      status: "pays_off";
      months: number;
      payoffDate: string;
      totalInterestCents: bigint;
      totalPaidCents: bigint;
      assumptions: string[];
    }
  | {
      status: "never";
      reason: "payment_does_not_cover_interest" | "beyond_horizon";
      monthlyInterestCents: bigint;
      assumptions: string[];
    };

/** Nearest cent. Half a cent rounds up. Zero when the balance or APR is zero. */
export function monthlyInterestCents(
  balanceCents: bigint,
  aprBasisPoints: number,
): bigint {
  if (balanceCents <= 0n || aprBasisPoints <= 0) return 0n;
  const numerator = balanceCents * BigInt(aprBasisPoints);
  const denominator = 10_000n * 12n;
  return (numerator + denominator / 2n) / denominator;
}

function addUtcMonths(isoDate: string, months: number): string {
  const date = parseUtcDate(isoDate);
  const day = date.getUTCDate();
  const shifted = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1),
  );
  const lastDay = new Date(
    Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth() + 1, 0),
  ).getUTCDate();
  shifted.setUTCDate(Math.min(day, lastDay));
  return formatUtcDate(shifted);
}

/**
 * Interest-aware payoff for one debt at a constant payment (rules.md Debt #15).
 * The payment is never treated as all principal. A payment that does not
 * exceed the month's interest does not get a payoff date.
 */
export function estimatePayoff(input: PayoffInput): PayoffEstimate {
  if (input.balanceCents < 0n || input.paymentCents < 0n) {
    throw new Error("A payoff estimate needs a balance and a payment.");
  }
  if (!Number.isInteger(input.aprBasisPoints) || input.aprBasisPoints < 0) {
    throw new Error("A payoff estimate needs an APR in basis points.");
  }
  if (input.balanceCents === 0n) {
    return { status: "paid", assumptions: ASSUMPTIONS };
  }

  let balance = input.balanceCents;
  let totalInterest = 0n;
  let totalPaid = 0n;

  for (let month = 1; month <= PAYOFF_HORIZON_MONTHS; month += 1) {
    const interest = monthlyInterestCents(balance, input.aprBasisPoints);
    if (input.paymentCents <= interest) {
      return {
        status: "never",
        reason: "payment_does_not_cover_interest",
        monthlyInterestCents: interest,
        assumptions: ASSUMPTIONS,
      };
    }

    const due = balance + interest;
    const paid = input.paymentCents < due ? input.paymentCents : due;
    balance -= paid - interest;
    totalInterest += interest;
    totalPaid += paid;

    if (balance === 0n) {
      return {
        status: "pays_off",
        months: month,
        payoffDate: addUtcMonths(input.asOfDate, month),
        totalInterestCents: totalInterest,
        totalPaidCents: totalPaid,
        assumptions: ASSUMPTIONS,
      };
    }
  }

  return {
    status: "never",
    reason: "beyond_horizon",
    monthlyInterestCents: monthlyInterestCents(
      input.balanceCents,
      input.aprBasisPoints,
    ),
    assumptions: ASSUMPTIONS,
  };
}
