import { addDays, formatUtcDate, parseUtcDate } from "@/lib/dates/utc";

/**
 * Recurring bills and when they fall due (rules.md Bills; criteria 3.6–3.8).
 * Due dates are projected on read; nothing here is stored.
 */

export const BILL_FREQUENCIES = ["monthly", "quarterly", "annual"] as const;
export type BillFrequency = (typeof BILL_FREQUENCIES)[number];

/** Fixed bills cost the same each time; variable ones are planned at a conservative estimate. */
export const BILL_AMOUNT_KINDS = ["fixed", "variable"] as const;
export type BillAmountKind = (typeof BILL_AMOUNT_KINDS)[number];

export interface BillSchedule {
  frequency: BillFrequency;
  /** 1–31. A day the month doesn't have (31 in April) is its last day. */
  dueDay: number;
  /**
   * Annual: the month it's due (1–12). Quarterly: any month it's due; it
   * repeats every three months from there. Null for monthly bills.
   */
  dueMonth: number | null;
}

export interface BillRecord extends BillSchedule {
  id: string;
  name: string;
  /** What to plan for each time: the amount, or a variable bill's conservative estimate. */
  amountCents: bigint;
  amountKind: BillAmountKind;
  paymentAccountId: string | null;
  isEssential: boolean;
  /** Autopay pays the bill; it says nothing about whether the cash is set aside (Bills #6). */
  isAutopay: boolean;
  /** Committed bills are reserved from Safe to Spend. */
  isCommitted: boolean;
  isActive: boolean;
}

export interface DueBill {
  billId: string;
  name: string;
  dueOn: string;
  amountCents: bigint;
  /** True when the amount is a variable bill's estimate (criterion 3.7). */
  isEstimate: boolean;
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function isDueInMonth(schedule: BillSchedule, month: number): boolean {
  if (schedule.frequency === "monthly") return true;
  const anchor = schedule.dueMonth ?? 1;
  if (schedule.frequency === "annual") return month === anchor;
  return (((month - anchor) % 3) + 3) % 3 === 0;
}

/**
 * Due dates from `fromDate` through `toDate`, inclusive. A bill due on the
 * 31st falls on the last day of a shorter month, never in the next month
 * (criterion 3.8).
 */
export function billDueDatesBetween(
  schedule: BillSchedule,
  fromDate: string,
  toDate: string,
): string[] {
  const from = parseUtcDate(fromDate);
  const to = parseUtcDate(toDate);
  const dates: string[] = [];
  let year = from.getUTCFullYear();
  let month = from.getUTCMonth() + 1;

  while (Date.UTC(year, month - 1, 1) <= to.getTime()) {
    if (isDueInMonth(schedule, month)) {
      const day = Math.min(schedule.dueDay, daysInMonth(year, month));
      const date = new Date(Date.UTC(year, month - 1, day));
      if (date >= from && date <= to) dates.push(formatUtcDate(date));
    }
    month += 1;
    if (month === 13) {
      month = 1;
      year += 1;
    }
  }
  return dates;
}

/** The first due date on or after `onOrAfter`. Every frequency recurs within a year. */
export function nextBillDueDate(
  schedule: BillSchedule,
  onOrAfter: string,
): string {
  const through = formatUtcDate(addDays(parseUtcDate(onOrAfter), 366));
  return billDueDatesBetween(schedule, onOrAfter, through)[0]!;
}

/**
 * Every due date of the given bills from `fromDate` through `toDate`,
 * earliest first: the upcoming obligations (criterion 3.6). Callers pass
 * only the bills that apply (active, and committed where reserving).
 */
export function billsDueBetween(
  bills: readonly BillRecord[],
  fromDate: string,
  toDate: string,
): DueBill[] {
  return bills
    .flatMap((bill) =>
      billDueDatesBetween(bill, fromDate, toDate).map((dueOn) => ({
        billId: bill.id,
        name: bill.name,
        dueOn,
        amountCents: bill.amountCents,
        isEstimate: bill.amountKind === "variable",
      })),
    )
    .sort((a, b) =>
      a.dueOn === b.dueOn
        ? a.name.localeCompare(b.name)
        : a.dueOn < b.dueOn
          ? -1
          : 1,
    );
}
