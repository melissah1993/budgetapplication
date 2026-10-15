import { centsSchema, isoDateSchema } from "@/lib/validation/finance";
import { parseUtcDate } from "@/lib/dates/utc";
import type { MoneyCents, RequiredMonthlyAllocation } from "@/types/finance";
import { addUtcMonths } from "./goal-trajectory";

export interface RequiredMonthlyAllocationInput {
  targetCents: MoneyCents;
  currentCents: MoneyCents;
  /** YYYY-MM-DD; required so the function never reads the wall clock. */
  asOfDate: string;
  /** YYYY-MM-DD, or null when the goal has no deadline. */
  targetDate: string | null;
}

function ceilDiv(numerator: bigint, denominator: bigint): bigint {
  return (numerator + denominator - 1n) / denominator;
}

/**
 * The most monthly contributions that land on or before `targetDate`, using
 * the same month arithmetic as the trajectory: contribution n completes on
 * `asOfDate` plus n months.
 */
function contributionsBefore(asOfDate: string, targetDate: string): number {
  const asOf = parseUtcDate(asOfDate);
  const target = parseUtcDate(targetDate);
  let months =
    (target.getUTCFullYear() - asOf.getUTCFullYear()) * 12 +
    (target.getUTCMonth() - asOf.getUTCMonth());
  while (months > 0 && addUtcMonths(asOfDate, months) > targetDate) {
    months -= 1;
  }
  return Math.max(0, months);
}

/**
 * The monthly amount a savings goal would need, from now on, to be funded by
 * its target date (Sprint 1B ticket 11).
 *
 * It answers the question a moved target date raises: the bucket does not
 * change, the requirement does. It is the inverse of
 * `projectNonDebtGoalTrajectory` — a bucket set to `requiredMonthlyCents`
 * projects completion on or before the target date — and, like it, a derived
 * projection that is never stored. Not for debt goals: an honest payoff
 * amount needs interest (rules.md Savings and goals #14).
 *
 * Rounds up to the cent, so the amount is never short.
 */
export function calculateRequiredMonthlyAllocation(
  input: RequiredMonthlyAllocationInput,
): RequiredMonthlyAllocation {
  centsSchema.parse(input.targetCents);
  centsSchema.parse(input.currentCents);
  isoDateSchema.parse(input.asOfDate);
  if (input.targetDate !== null) {
    isoDateSchema.parse(input.targetDate);
  }

  const remainingCents =
    input.targetCents > input.currentCents
      ? input.targetCents - input.currentCents
      : 0n;

  if (remainingCents === 0n) {
    return { status: "funded" };
  }
  if (input.targetDate === null) {
    return { status: "no_target_date", remainingCents };
  }
  if (input.targetDate < input.asOfDate) {
    return { status: "target_date_passed", remainingCents };
  }

  const months = contributionsBefore(input.asOfDate, input.targetDate);
  // The target date is less than a month away: no monthly contribution lands
  // in time, so the whole remainder is due before it.
  if (months === 0) {
    return { status: "due_within_a_month", remainingCents };
  }

  return {
    status: "required",
    requiredMonthlyCents: ceilDiv(remainingCents, BigInt(months)),
    months,
    remainingCents,
  };
}
