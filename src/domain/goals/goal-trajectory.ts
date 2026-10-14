import { centsSchema, isoDateSchema } from "@/lib/validation/finance";
import { formatUtcDate, parseUtcDate } from "@/lib/dates/utc";
import type { GoalTrajectory, MoneyCents } from "@/types/finance";

const MAX_PROJECTION_MONTHS = 600;

export interface NonDebtGoalTrajectoryInput {
  targetCents: MoneyCents;
  currentCents: MoneyCents;
  /** Recurring commitment from the funding bucket's active target. */
  recurringCommittedCents: MoneyCents;
  /** YYYY-MM-DD; required so the function never reads the wall clock. */
  asOfDate: string;
  /** YYYY-MM-DD when the user set a deadline. */
  targetDate?: string | null;
}

function ceilDiv(numerator: bigint, denominator: bigint): bigint {
  return (numerator + denominator - 1n) / denominator;
}

/** `isoDate` plus whole months, clamped to the last day of a shorter month. */
export function addUtcMonths(isoDate: string, months: number): string {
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

function assumptions(input: NonDebtGoalTrajectoryInput): string[] {
  return [
    "This is a linear projection from the funding bucket's recurring committed amount, not a guarantee.",
    "Goal progress uses explicit funded amounts only; bucket spend does not count as funding.",
    "The recurring commitment is the funding bucket's active budget-period target, not a separate goal paycheck allocation.",
    input.targetDate
      ? "On/off track compares the projected completion date to the goal's target date."
      : "No target date is set, so on-track means the current recurring commitment is progressing toward the target.",
  ];
}

/**
 * Linear trajectory for non-debt goals only (rules.md Savings #15).
 * Debt-payoff forecasting is out of scope until rate history and the debt
 * optimizer ship — do not call this for debt_payoff / promo_payoff goals.
 *
 * Derived read: never persist the result as authoritative (data-model.md #9).
 */
export function projectNonDebtGoalTrajectory(
  input: NonDebtGoalTrajectoryInput,
): GoalTrajectory {
  centsSchema.parse(input.targetCents);
  centsSchema.parse(input.currentCents);
  centsSchema.parse(input.recurringCommittedCents);
  isoDateSchema.parse(input.asOfDate);
  if (input.targetDate) {
    isoDateSchema.parse(input.targetDate);
  }

  const remainingCents =
    input.targetCents > input.currentCents
      ? input.targetCents - input.currentCents
      : 0n;

  if (remainingCents === 0n) {
    return {
      status: "funded",
      projectedCompletionDate: input.asOfDate,
      monthsRemaining: 0,
      remainingCents: 0n,
      recurringCommittedCents: input.recurringCommittedCents,
      assumptions: assumptions(input),
    };
  }

  if (input.recurringCommittedCents <= 0n) {
    return {
      status: "off_track",
      projectedCompletionDate: null,
      monthsRemaining: null,
      remainingCents,
      recurringCommittedCents: input.recurringCommittedCents,
      assumptions: [
        ...assumptions(input),
        "No recurring commitment from a funding bucket, so completion cannot be projected.",
      ],
    };
  }

  const monthsBig = ceilDiv(remainingCents, input.recurringCommittedCents);
  if (monthsBig > BigInt(MAX_PROJECTION_MONTHS)) {
    return {
      status: "off_track",
      projectedCompletionDate: null,
      monthsRemaining: null,
      remainingCents,
      recurringCommittedCents: input.recurringCommittedCents,
      assumptions: [
        ...assumptions(input),
        "Projected completion exceeds the 50-year horizon used for this linear estimate.",
      ],
    };
  }

  const monthsRemaining = Number(monthsBig);
  const projectedCompletionDate = addUtcMonths(input.asOfDate, monthsRemaining);
  const onTrack =
    !input.targetDate || projectedCompletionDate <= input.targetDate;

  return {
    status: onTrack ? "on_track" : "off_track",
    projectedCompletionDate,
    monthsRemaining,
    remainingCents,
    recurringCommittedCents: input.recurringCommittedCents,
    assumptions: assumptions(input),
  };
}
