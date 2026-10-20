import {
  billsDueBetween,
  nextBillDueDate,
  type BillFrequency,
  type BillRecord,
} from "@/domain/cash-flow/bills";
import {
  nextPaycheck,
  type PayScheduleRecord,
} from "@/domain/paychecks/schedule";
import { formatIsoDateWithWeekday } from "@/lib/dates/format";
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

/** Not tracked until bills can be assigned to paychecks. */
export const FUNDING_NOT_PLANNED = "Funding not planned yet";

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
  };
}

/**
 * The Bills screen. `today` is the user's calendar date. Due dates are
 * projections from each bill's schedule; a variable bill shows its
 * conservative estimate (rules.md Bills #5).
 */
export function buildBillsViewModel(
  input: {
    bills: readonly BillRecord[];
    accounts: readonly FinancialAccountRecord[];
    schedules: readonly PayScheduleRecord[];
  },
  today: string,
): BillsViewModel {
  const accounts = new Map(input.accounts.map((a) => [a.id, a]));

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
        fundingLabel: FUNDING_NOT_PLANNED,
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
  };
}
