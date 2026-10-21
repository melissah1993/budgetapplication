import {
  billsDueBetween,
  nextBillDueDate,
  type BillFrequency,
  type BillRecord,
} from "@/domain/cash-flow/bills";
import {
  fundBills,
  type BillOccurrenceFunding,
  type FundedBill,
} from "@/domain/cash-flow/bill-funding";
import type { PaycheckRecord } from "@/domain/paychecks/received";
import {
  nextPaycheck,
  type PayScheduleRecord,
} from "@/domain/paychecks/schedule";
import {
  formatIsoDateWithWeekday,
  formatIsoMonthDay,
} from "@/lib/dates/format";
import { addDays, formatUtcDate, parseUtcDate } from "@/lib/dates/utc";
import { formatCents } from "@/lib/money/format";
import type { FinancialAccountRecord } from "@/types/finance";
import { dayOfMonthLabel } from "@/features/paychecks/view-model";
import type {
  BillFormValues,
  BillView,
  BillsViewModel,
  DueSoonView,
} from "./types";

export const BILLS_DESCRIPTION =
  "What you pay regularly, when it's due, and the account it comes from. Bills due before your next payday are what Safe to Spend sets aside.";

export const FREQUENCY_OPTIONS: readonly {
  value: BillFrequency;
  label: string;
}[] = [
  { value: "monthly", label: "Every month" },
  { value: "quarterly", label: "Every 3 months" },
  { value: "annual", label: "Every year" },
];

const PERIOD_LABELS: Record<BillFrequency, string> = {
  monthly: "/ month",
  quarterly: "/ quarter",
  annual: "/ year",
};

/** Shown when no pay schedule exists to fund bills from. */
export const FUNDING_NEEDS_PAY = "Add a pay schedule to plan how it's paid";

export const STRATEGY_OPTIONS = [
  { value: "before_due", label: "The last payday before it's due" },
  { value: "split", label: "Split across the last two paydays" },
] as const;

/** Bills are funded for this far ahead, so even a yearly one has a next date. */
const FUNDING_HORIZON_DAYS = 400;

function paychecksLabel(paydays: string[]): string {
  const days = paydays.map(formatIsoMonthDay);
  return days.length === 1
    ? `the ${days[0]} paycheck`
    : `the ${days.join(" and ")} paychecks`;
}

/** Which paycheck covers one due date, in words. */
export function fundingLabelFor(o: BillOccurrenceFunding): string {
  const paydays = o.shares.map((s) => s.payday);
  switch (o.status) {
    case "uncovered":
      return "No payday in the five weeks before it's due";
    case "funded":
      return `Funded by ${paychecksLabel(paydays)}`;
    case "partly_funded": {
      const got = o.shares.filter((s) => s.received).map((s) => s.payday);
      const waiting = o.shares.filter((s) => !s.received).map((s) => s.payday);
      return `Partly funded: ${got.map(formatIsoMonthDay).join(", ")} received, ${waiting.map(formatIsoMonthDay).join(", ")} expected`;
    }
    case "planned":
      return `Planned from ${paychecksLabel(paydays)}`;
  }
}

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

export const MONTH_OPTIONS = MONTHS.map((label, i) => ({
  value: i + 1,
  label,
}));

function cadenceLabel(bill: BillRecord): string {
  const day = dayOfMonthLabel(bill.dueDay);
  if (bill.frequency === "monthly") return `Monthly · due the ${day}`;
  const anchor = bill.dueMonth ?? 1;
  if (bill.frequency === "annual") {
    return bill.dueDay >= 31
      ? `Yearly · due the last day of ${MONTHS[anchor - 1]}`
      : `Yearly · due ${MONTHS[anchor - 1]} ${bill.dueDay}`;
  }
  const months = [0, 3, 6, 9]
    .map((offset) => ((anchor - 1 + offset) % 12) + 1)
    .sort((a, b) => a - b)
    .map((m) => MONTHS[m - 1])
    .join(", ");
  return `Every 3 months · ${months} · the ${day}`;
}

function accountLabel(account: FinancialAccountRecord): string {
  return account.maskedIdentifier
    ? `${account.name} •••• ${account.maskedIdentifier}`
    : account.name;
}

export function emptyBillForm(): BillFormValues {
  return {
    id: null,
    name: "",
    amountKind: "fixed",
    amountCents: null,
    frequency: "monthly",
    dueDay: 1,
    dueMonth: null,
    paymentAccountId: null,
    isEssential: true,
    isAutopay: false,
    strategy: "before_due",
    scheduleId: null,
  };
}

/**
 * The Bills screen. `today` is the user's calendar date. Due dates are
 * projections from each bill's schedule; a variable bill shows its
 * conservative estimate (rules.md Bills #5).
 */
export function buildBillsViewModel(
  input: {
    bills: readonly FundedBill[];
    accounts: readonly FinancialAccountRecord[];
    schedules: readonly PayScheduleRecord[];
    /** Recorded paydays, so a received paycheck reads as funding. */
    paychecks?: readonly PaycheckRecord[];
  },
  today: string,
): BillsViewModel {
  const accounts = new Map(input.accounts.map((a) => [a.id, a]));
  const activeSchedules = input.schedules.filter((s) => s.isActive);
  const scheduleNames = new Map(input.schedules.map((s) => [s.id, s.name]));
  const funding = fundBills({
    bills: input.bills.filter((bill) => bill.isActive),
    schedules: activeSchedules,
    records: input.paychecks ?? [],
    fromDate: today,
    toDate: formatUtcDate(addDays(parseUtcDate(today), FUNDING_HORIZON_DAYS)),
  });
  const firstFunding = new Map<string, BillOccurrenceFunding>();
  for (const o of funding.occurrences) {
    if (!firstFunding.has(o.billId)) firstFunding.set(o.billId, o);
  }
  const byOccurrence = new Map(
    funding.occurrences.map((o) => [`${o.billId}:${o.dueOn}`, o]),
  );

  const bills: BillView[] = [...input.bills]
    .sort((a, b) => Number(b.isActive) - Number(a.isActive))
    .map((bill) => {
      const account = bill.paymentAccountId
        ? accounts.get(bill.paymentAccountId)
        : undefined;
      return {
        id: bill.id,
        name: bill.name,
        amountLabel: formatCents(bill.amountCents),
        periodLabel: PERIOD_LABELS[bill.frequency],
        isEstimate: bill.amountKind === "variable",
        cadenceLabel: cadenceLabel(bill),
        nextDueLabel: bill.isActive
          ? `Next due ${formatIsoDateWithWeekday(nextBillDueDate(bill, today))}`
          : null,
        accountLabel: account
          ? `Paid from ${accountLabel(account)}${account.closedAt ? " (closed)" : ""}`
          : "No account chosen",
        essentialLabel: bill.isEssential ? "Essential" : "Optional",
        autopayLabel: bill.isAutopay ? "Autopay on" : "Autopay off",
        fundingRuleLabel: `${
          bill.strategy === "split"
            ? "Split across the last two paydays before it's due"
            : "From the last payday before it's due"
        }${
          bill.scheduleId
            ? ` · ${scheduleNames.get(bill.scheduleId) ?? "a removed schedule"}`
            : ""
        }`,
        fundingLabel: !bill.isActive
          ? null
          : activeSchedules.length === 0
            ? FUNDING_NEEDS_PAY
            : fundingLabelFor(firstFunding.get(bill.id)!),
        fundingStatus:
          bill.isActive && activeSchedules.length > 0
            ? firstFunding.get(bill.id)!.status
            : null,
        isActive: bill.isActive,
        form: {
          id: bill.id,
          name: bill.name,
          amountKind: bill.amountKind,
          amountCents: bill.amountCents,
          frequency: bill.frequency,
          dueDay: bill.dueDay,
          dueMonth: bill.dueMonth,
          paymentAccountId: bill.paymentAccountId,
          isEssential: bill.isEssential,
          isAutopay: bill.isAutopay,
          strategy: bill.strategy,
          scheduleId: bill.scheduleId,
        },
      };
    });

  const payday = nextPaycheck(
    input.schedules.filter((s) => s.isActive),
    today,
  );
  let dueSoon: DueSoonView = { status: "no_payday" };
  if (payday) {
    const due = billsDueBetween(
      input.bills.filter((bill) => bill.isActive),
      today,
      payday.expectedOn,
    );
    const total = due.reduce((sum, d) => sum + d.amountCents, 0n);
    const paydayLabel = formatIsoDateWithWeekday(payday.expectedOn);
    dueSoon = {
      status: "ready",
      paydayLabel,
      items: due.map((d) => ({
        key: `${d.billId}:${d.dueOn}`,
        dateLabel: formatIsoDateWithWeekday(d.dueOn),
        name: d.name,
        amountLabel: formatCents(d.amountCents),
        isEstimate: d.isEstimate,
        fundingLabel: fundingLabelFor(
          byOccurrence.get(`${d.billId}:${d.dueOn}`)!,
        ),
      })),
      totalLabel: `${formatCents(total)} due by ${paydayLabel}`,
    };
  }

  return {
    bills,
    dueSoon,
    accountOptions: input.accounts
      .filter((a) => a.closedAt === null)
      .map((a) => ({ value: a.id, label: accountLabel(a) })),
    scheduleOptions: activeSchedules.map((s) => ({
      value: s.id,
      label: s.name,
    })),
  };
}
