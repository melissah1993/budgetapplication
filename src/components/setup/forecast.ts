/**
 * Goal forecasting — pure functions, no React.
 *
 * A goal's recurring contribution ALWAYS comes from its funding bucket's
 * monthly target; goals never carry their own amount. Changing a bucket's
 * allocation therefore changes every forecast fed by it. Changing a goal's
 * target only changes whether the existing allocation stays on trajectory.
 *
 * All money here is in whole dollars (prototype convention).
 */

import { type Bucket, type Goal, formatUSD } from "./setup-types";

export type TrajectoryStatus = "on" | "off" | "unknown" | "reached";

export interface Forecast {
  status: TrajectoryStatus;
  /** The recurring monthly contribution from the funding bucket. */
  monthly: number;
  projectedDate: Date | null;
  /** Short status line, e.g. "On trajectory" / "Off trajectory". */
  headline: string;
  /** One-sentence telemetry detail. */
  detail: string;
  /** Suggested monthly allocation to hit the target date (off-trajectory). */
  requiredMonthly?: number;
  /** Debt only: estimated interest accrued this month. */
  interestThisMonth?: number;
  /** Debt only: estimated total remaining interest until payoff. */
  totalInterest?: number;
}

const MAX_MONTHS = 1200; // 100 years — simulation guard rail.

export function addMonths(date: Date, months: number): Date {
  const d = new Date(date.getTime());
  d.setMonth(d.getMonth() + Math.round(months));
  return d;
}

export function formatMonthYear(date: Date): string {
  return date.toLocaleDateString("en-US", { month: "short", year: "numeric" });
}

export function parseISODate(iso: string): Date | null {
  if (!iso) return null;
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return null;
  return new Date(Date.UTC(y, m - 1, d));
}

/** Whole months from now until `target` (can be negative if past). */
function monthsUntil(target: Date): number {
  const now = new Date();
  const nowIdx = now.getFullYear() * 12 + now.getMonth();
  const targetIdx = target.getUTCFullYear() * 12 + target.getUTCMonth();
  return targetIdx - nowIdx;
}

/** Whole months from now until an ISO date, or null when unset/invalid. */
export function monthsUntilISO(iso: string): number | null {
  const target = parseISODate(iso);
  return target ? monthsUntil(target) : null;
}

/** Level payment needed to clear `balance` in `n` months at monthly rate `r`. */
function requiredPayment(balance: number, r: number, n: number): number {
  if (n <= 0) return balance;
  if (r <= 0) return Math.ceil(balance / n);
  const factor = Math.pow(1 + r, n);
  return Math.ceil((balance * r * factor) / (factor - 1));
}

/** Forecast a savings-style goal (accumulate toward a target amount). */
export function forecastSavings(
  currentAmount: number,
  targetAmount: number,
  monthly: number,
  targetISO: string,
): Forecast {
  const remaining = Math.max(0, targetAmount - currentAmount);

  if (targetAmount > 0 && remaining <= 0) {
    return {
      status: "reached",
      monthly,
      projectedDate: null,
      headline: "Goal reached",
      detail: "You've already hit this target.",
    };
  }

  if (monthly <= 0) {
    return {
      status: "unknown",
      monthly,
      projectedDate: null,
      headline: "No funding yet",
      detail:
        "Set a monthly amount on the funding bucket to project a completion date.",
    };
  }

  const months = Math.ceil(remaining / monthly);
  const projectedDate = addMonths(new Date(), months);
  const target = parseISODate(targetISO);

  if (!target) {
    return {
      status: "on",
      monthly,
      projectedDate,
      headline: `Projected completion: ${formatMonthYear(projectedDate)}`,
      detail: `Projected completion ${formatMonthYear(projectedDate)} at ${formatUSD(monthly)}/mo.`,
    };
  }

  const monthsToTarget = Math.max(1, monthsUntil(target));

  if (months <= monthsToTarget) {
    return {
      status: "on",
      monthly,
      projectedDate,
      headline: "On trajectory",
      detail: `Projected to reach your goal by ${formatMonthYear(projectedDate)}, ahead of your ${formatMonthYear(target)} target.`,
    };
  }

  const requiredMonthly = Math.ceil(remaining / monthsToTarget);
  return {
    status: "off",
    monthly,
    projectedDate,
    requiredMonthly,
    headline: "Off trajectory",
    detail: `At ${formatUSD(monthly)}/mo, you're projected to reach this goal in ${formatMonthYear(projectedDate)}. Increase this bucket to approximately ${formatUSD(requiredMonthly)}/mo to reach your ${formatMonthYear(target)} target.`,
  };
}

/**
 * Forecast a debt payoff, accounting for interest. Only the portion of the
 * payment above accrued interest reduces principal — the whole payment is
 * never treated as principal.
 */
export function forecastDebt(
  balance: number,
  aprPercent: number,
  monthly: number,
  targetISO: string,
): Forecast {
  const r = Math.max(0, aprPercent) / 100 / 12;
  const interestThisMonth = Math.round(balance * r);

  if (balance <= 0) {
    return {
      status: "reached",
      monthly,
      projectedDate: null,
      headline: "Paid off",
      detail: "This balance is already cleared.",
      interestThisMonth: 0,
      totalInterest: 0,
    };
  }

  if (monthly <= 0) {
    return {
      status: "unknown",
      monthly,
      projectedDate: null,
      headline: "No payment yet",
      detail:
        "Set a monthly amount on the funding bucket to project a payoff date.",
      interestThisMonth,
    };
  }

  // Payment must exceed the first month's interest or the balance never falls.
  if (monthly <= balance * r) {
    return {
      status: "off",
      monthly,
      projectedDate: null,
      headline: "Off trajectory",
      detail: `At ${formatUSD(monthly)}/mo you're only covering interest (about ${formatUSD(interestThisMonth)}/mo). Increase this bucket above the monthly interest to make progress.`,
      interestThisMonth,
    };
  }

  let bal = balance;
  let months = 0;
  let totalInterest = 0;
  while (bal > 0 && months < MAX_MONTHS) {
    const interest = bal * r;
    totalInterest += interest;
    bal = bal + interest - monthly;
    months += 1;
  }
  const projectedDate = addMonths(new Date(), months);
  const roundedInterest = Math.round(totalInterest);
  const target = parseISODate(targetISO);
  const base = {
    monthly,
    projectedDate,
    interestThisMonth,
    totalInterest: roundedInterest,
  };

  if (!target) {
    return {
      ...base,
      status: "on",
      headline: `Projected payoff: ${formatMonthYear(projectedDate)}`,
      detail: `Projected payoff ${formatMonthYear(projectedDate)} · about ${formatUSD(roundedInterest)} remaining interest at ${aprPercent}% APR.`,
    };
  }

  const monthsToTarget = Math.max(1, monthsUntil(target));
  if (months <= monthsToTarget) {
    return {
      ...base,
      status: "on",
      headline: "On trajectory",
      detail: `Projected payoff ${formatMonthYear(projectedDate)}, ahead of your ${formatMonthYear(target)} target. About ${formatUSD(roundedInterest)} interest remaining.`,
    };
  }

  const requiredMonthly = requiredPayment(balance, r, monthsToTarget);
  return {
    ...base,
    status: "off",
    requiredMonthly,
    headline: "Off trajectory",
    detail: `At ${formatUSD(monthly)}/mo, projected payoff is ${formatMonthYear(projectedDate)}. Increase this bucket to approximately ${formatUSD(requiredMonthly)}/mo to clear it by ${formatMonthYear(target)}.`,
  };
}

/** Forecast a goal from its funding bucket, or null when unfunded. */
export function forecastGoal(goal: Goal, bucket: Bucket | null): Forecast | null {
  if (!bucket) return null;
  const monthly = bucket.monthlyTarget || 0;
  if (goal.type === "debt_payoff") {
    return forecastDebt(goal.currentAmount, goal.apr, monthly, goal.targetDate);
  }
  return forecastSavings(
    goal.currentAmount,
    goal.targetAmount,
    monthly,
    goal.targetDate,
  );
}
