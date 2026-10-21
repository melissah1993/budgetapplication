import { addDays, formatUtcDate, parseUtcDate } from "@/lib/dates/utc";
import type { PaycheckRecord } from "@/domain/paychecks/received";
import {
  upcomingPaychecks,
  type PayScheduleRecord,
} from "@/domain/paychecks/schedule";
import { billsDueBetween, type BillRecord } from "./bills";

/**
 * Which paycheck covers each bill (US-072, US-073; rules.md Bills #10).
 *
 * Funding is derived on read from each bill's rule, like paydays are, so
 * nothing per payday is stored:
 *
 * - `before_due`: the last payday on or before the due date;
 * - `split`: the last two such paydays, the earlier one taking the larger
 *   half when the amount doesn't divide evenly.
 *
 * A bill may name one pay schedule to be paid from; otherwise every active
 * schedule's paydays count. A skipped payday covers nothing, and a payday
 * more than `LOOKBACK_DAYS` before the due date is too early to count.
 */

export const FUNDING_STRATEGIES = ["before_due", "split"] as const;
export type FundingStrategy = (typeof FUNDING_STRATEGIES)[number];

/** How far before a due date a payday can still cover it. */
export const LOOKBACK_DAYS = 35;

export interface BillFundingRule {
  strategy: FundingStrategy;
  /** Null: any active schedule's paydays. */
  scheduleId: string | null;
}

export type FundedBill = BillRecord & BillFundingRule;

/** One payday's part of a bill. */
export interface FundingShare {
  scheduleId: string;
  payday: string;
  amountCents: bigint;
  /** The payday was marked received: this share's money has arrived. */
  received: boolean;
}

/**
 * - `funded`: every covering payday has been received.
 * - `partly_funded`: some have.
 * - `planned`: covered by paydays still expected.
 * - `uncovered`: no payday falls in the window before it's due.
 */
export type FundingStatus =
  "funded" | "partly_funded" | "planned" | "uncovered";

export interface BillOccurrenceFunding {
  billId: string;
  name: string;
  dueOn: string;
  amountCents: bigint;
  isEstimate: boolean;
  shares: FundingShare[];
  status: FundingStatus;
}

export interface PaydayFunding {
  scheduleId: string;
  payday: string;
  /** The schedule's expected take-home for this payday. */
  expectedAmountCents: bigint;
  received: boolean;
  bills: { billId: string; name: string; dueOn: string; amountCents: bigint }[];
  assignedCents: bigint;
  /** Take-home left after its bills; negative when the bills exceed it. */
  leftCents: bigint;
}

const key = (scheduleId: string, payday: string) => `${scheduleId}:${payday}`;
const shift = (date: string, days: number) =>
  formatUtcDate(addDays(parseUtcDate(date), days));

function shareAmounts(amount: bigint, parts: number): bigint[] {
  if (parts <= 1) return [amount];
  const later = amount / 2n;
  return [amount - later, later];
}

/**
 * Funding for every bill due from `fromDate` through `toDate`, and what
 * each payday covers. Callers pass active bills and schedules.
 */
export function fundBills(input: {
  bills: readonly FundedBill[];
  schedules: readonly PayScheduleRecord[];
  records: readonly PaycheckRecord[];
  fromDate: string;
  toDate: string;
}): { occurrences: BillOccurrenceFunding[]; paydays: PaydayFunding[] } {
  const { bills, schedules, records, fromDate, toDate } = input;

  const status = new Map(
    records.map((r) => [key(r.scheduleId, r.expectedOn), r.status]),
  );
  const available = upcomingPaychecks(
    schedules,
    shift(fromDate, -LOOKBACK_DAYS),
    toDate,
  ).filter((p) => status.get(key(p.scheduleId, p.expectedOn)) !== "skipped");

  const paydays = new Map<string, PaydayFunding>(
    available.map((p) => [
      key(p.scheduleId, p.expectedOn),
      {
        scheduleId: p.scheduleId,
        payday: p.expectedOn,
        expectedAmountCents: p.expectedAmountCents,
        received: status.get(key(p.scheduleId, p.expectedOn)) === "received",
        bills: [],
        assignedCents: 0n,
        leftCents: p.expectedAmountCents,
      },
    ]),
  );

  const rules = new Map(bills.map((b) => [b.id, b]));
  const occurrences = billsDueBetween(bills, fromDate, toDate).map(
    (due): BillOccurrenceFunding => {
      const rule = rules.get(due.billId)!;
      const earliest = shift(due.dueOn, -LOOKBACK_DAYS);
      const candidates = available.filter(
        (p) =>
          p.expectedOn <= due.dueOn &&
          p.expectedOn >= earliest &&
          (rule.scheduleId === null || p.scheduleId === rule.scheduleId),
      );
      // The latest one or two, earliest first (it takes the larger half).
      const chosen = candidates.slice(-(rule.strategy === "split" ? 2 : 1));
      const amounts = shareAmounts(due.amountCents, chosen.length);
      const shares: FundingShare[] = chosen.map((p, i) => {
        const payday = paydays.get(key(p.scheduleId, p.expectedOn))!;
        const amountCents = amounts[i]!;
        payday.bills.push({
          billId: due.billId,
          name: due.name,
          dueOn: due.dueOn,
          amountCents,
        });
        payday.assignedCents += amountCents;
        payday.leftCents -= amountCents;
        return {
          scheduleId: p.scheduleId,
          payday: p.expectedOn,
          amountCents,
          received: payday.received,
        };
      });

      const receivedCount = shares.filter((s) => s.received).length;
      return {
        billId: due.billId,
        name: due.name,
        dueOn: due.dueOn,
        amountCents: due.amountCents,
        isEstimate: due.isEstimate,
        shares,
        status:
          shares.length === 0
            ? "uncovered"
            : receivedCount === shares.length
              ? "funded"
              : receivedCount > 0
                ? "partly_funded"
                : "planned",
      };
    },
  );

  return {
    occurrences,
    paydays: [...paydays.values()].sort((a, b) =>
      a.payday === b.payday
        ? a.scheduleId.localeCompare(b.scheduleId)
        : a.payday < b.payday
          ? -1
          : 1,
    ),
  };
}
