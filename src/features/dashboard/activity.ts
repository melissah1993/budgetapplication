import type { AccountGroupSummary } from "@/domain/accounts/account-roles";
import { nextBillDueDate } from "@/domain/cash-flow/bills";
import type { FundedBill } from "@/domain/cash-flow/bill-funding";
import {
  cashFlowRole,
  summarizeMonthlyCashFlow,
} from "@/domain/cash-flow/summarize-month";
import { spendingByCategory } from "@/domain/cash-flow/spending-by-category";
import type { PayScheduleRecord } from "@/domain/paychecks/schedule";
import { buildBillsViewModel } from "@/features/bills/view-model";
import { formatIsoMonth } from "@/lib/dates/format";
import { shiftIsoMonth } from "@/lib/dates/utc";
import { formatCents } from "@/lib/money/format";
import { ledgerHref } from "@/lib/validation/ledger";
import type {
  FinancialAccountRecord,
  TransactionRecord,
} from "@/types/finance";
import type {
  CashPositionView,
  FlowMonthView,
  FlowSeriesView,
  MonthMetricView,
  PeriodView,
  SpendingBreakdownView,
  UpcomingBillsView,
} from "./types";

export interface DashboardMonthInput {
  month: string;
  truncated: boolean;
  transactions: TransactionRecord[];
}

export interface DashboardActivityInput {
  /** The month the header is showing, `YYYY-MM`. */
  reportingMonth: string;
  /** The user's current calendar month. Navigation never goes past it. */
  currentMonth: string;
  span: { first: string; last: string } | null;
  buckets: { id: string; name: string }[];
  months: DashboardMonthInput[];
}

const NO_TRANSACTIONS = "No transactions recorded for this month.";
const EXCLUSION_NOTE =
  "Transfers, card payments, and debt payments in this month are not counted as income or spending.";

function monthHref(month: string, currentMonth: string): string {
  return month === currentMonth ? "/dashboard" : `/dashboard?month=${month}`;
}

export function reportingPeriod(
  activity: DashboardActivityInput | null,
): PeriodView {
  if (!activity) {
    return { label: "Current month", previousHref: null, nextHref: null };
  }
  const { reportingMonth, currentMonth, span } = activity;
  const previous = shiftIsoMonth(reportingMonth, -1);
  const first = span?.first.slice(0, 7) ?? null;
  return {
    label: formatIsoMonth(`${reportingMonth}-01`),
    previousHref:
      first !== null && previous >= first
        ? monthHref(previous, currentMonth)
        : null,
    nextHref:
      reportingMonth < currentMonth
        ? monthHref(shiftIsoMonth(reportingMonth, 1), currentMonth)
        : null,
  };
}

export function planMonthNote(
  activity: DashboardActivityInput | null,
): string | null {
  if (!activity || activity.reportingMonth === activity.currentMonth) {
    return null;
  }
  const current = formatIsoMonth(`${activity.currentMonth}-01`);
  return `The plan below is for ${current}, the current month. Changing the reporting month does not change the plan.`;
}

function groupTotal(
  groups: readonly AccountGroupSummary[],
  name: AccountGroupSummary["group"],
): bigint | null {
  const group = groups.find((item) => item.group === name);
  return group ? group.totalCents : null;
}

export function cashPosition(
  groups: readonly AccountGroupSummary[] | null,
  months?: { reportingMonth: string; currentMonth: string },
): CashPositionView {
  const protectedTotal =
    groups === null ? null : groupTotal(groups, "protected");
  const protectedSavings =
    protectedTotal === null
      ? null
      : `${formatCents(protectedTotal)} in protected savings, not included`;

  if (groups === null) {
    return {
      status: "unavailable",
      message: "Not available yet",
      protectedSavings: null,
    };
  }

  const spendable = groupTotal(groups, "spendable");
  const other = groupTotal(groups, "other_cash");
  if (spendable === null && other === null) {
    return {
      status: "unavailable",
      message: "Not available yet",
      protectedSavings,
    };
  }

  const periodNote =
    months && months.reportingMonth !== months.currentMonth
      ? "This is today's balance, not the balance at the end of the reporting month."
      : null;

  return {
    status: "available",
    total: formatCents((spendable ?? 0n) + (other ?? 0n)),
    caption:
      "Checking and other cash accounts, as last confirmed. Emergency savings and debt are not included.",
    protectedSavings,
    timingLabel: "Today",
    periodNote,
  };
}

function monthOf(
  activity: DashboardActivityInput,
  month: string,
): DashboardMonthInput | null {
  return activity.months.find((item) => item.month === month) ?? null;
}

function measured(transactions: readonly TransactionRecord[]): {
  income: boolean;
  spending: boolean;
  excluded: boolean;
} {
  let income = false;
  let spending = false;
  let excluded = false;
  for (const transaction of transactions) {
    const role = cashFlowRole(transaction);
    if (role === "income") income = true;
    else if (role === "spending" || role === "offset") spending = true;
    else if (role === "transfer" || role === "ignored") {
      if (
        transaction.status !== "void" &&
        transaction.status !== "pending" &&
        transaction.isExcludedFromSpending !== true &&
        (role === "transfer" ||
          transaction.transactionType === "credit_card_payment" ||
          transaction.transactionType === "debt_payment")
      ) {
        excluded = true;
      }
    }
  }
  return { income, spending, excluded };
}

function comparison(
  current: bigint,
  previous: bigint,
  previousMonth: string,
): string {
  const delta = current - previous;
  const label = formatIsoMonth(`${previousMonth}-01`).split(" ")[0] ?? "";
  if (delta === 0n) return `Same as ${label}`;
  const amount = formatCents(delta < 0n ? -delta : delta);
  return delta > 0n
    ? `${amount} more than ${label}`
    : `${amount} less than ${label}`;
}

export function monthMetrics(activity: DashboardActivityInput | null): {
  income: MonthMetricView;
  spending: MonthMetricView;
  exclusionNote: string | null;
} {
  if (!activity) {
    return {
      income: {
        status: "unavailable",
        message: NO_TRANSACTIONS,
        truncated: false,
      },
      spending: {
        status: "unavailable",
        message: NO_TRANSACTIONS,
        truncated: false,
      },
      exclusionNote: null,
    };
  }

  const selected = monthOf(activity, activity.reportingMonth);
  if (!selected) {
    return {
      income: {
        status: "unavailable",
        message: NO_TRANSACTIONS,
        truncated: false,
      },
      spending: {
        status: "unavailable",
        message: NO_TRANSACTIONS,
        truncated: false,
      },
      exclusionNote: null,
    };
  }

  const summary = summarizeMonthlyCashFlow(selected.transactions);
  const flags = measured(selected.transactions);
  const truncated = selected.truncated;
  const previousMonth = shiftIsoMonth(activity.reportingMonth, -1);
  const previous = monthOf(activity, previousMonth);
  const previousFlags = previous ? measured(previous.transactions) : null;
  const previousSummary = previous
    ? summarizeMonthlyCashFlow(previous.transactions)
    : null;
  // A month still in progress is not comparable to a finished month.
  const comparable = activity.reportingMonth !== activity.currentMonth;

  return {
    income: flags.income
      ? {
          status: "actual",
          amount: formatCents(summary.incomeCents),
          comparison:
            comparable && previousFlags?.income && previousSummary
              ? comparison(
                  summary.incomeCents,
                  previousSummary.incomeCents,
                  previousMonth,
                )
              : null,
          truncated,
        }
      : {
          status: "unavailable",
          message: "No income recorded for this month.",
          truncated,
        },
    spending: flags.spending
      ? {
          status: "actual",
          amount: formatCents(summary.spendingCents),
          comparison:
            comparable && previousFlags?.spending && previousSummary
              ? comparison(
                  summary.spendingCents,
                  previousSummary.spendingCents,
                  previousMonth,
                )
              : null,
          truncated,
        }
      : {
          status: "unavailable",
          message: "No spending recorded for this month.",
          truncated,
        },
    exclusionNote:
      flags.excluded && !flags.income && !flags.spending
        ? EXCLUSION_NOTE
        : null,
  };
}

function percentNumber(part: bigint, whole: bigint): number {
  if (whole <= 0n || part <= 0n) return 0;
  return Number((part * 10000n) / whole) / 100;
}

export function formatShare(part: bigint, whole: bigint): string {
  if (whole <= 0n || part <= 0n) return "0%";
  const hundredths = (part * 10000n) / whole;
  const wholePercent = hundredths / 100n;
  const fraction = hundredths % 100n;
  if (fraction === 0n) return `${wholePercent}%`;
  if (fraction % 10n === 0n) return `${wholePercent}.${fraction / 10n}%`;
  return `${wholePercent}.${fraction.toString().padStart(2, "0")}%`;
}

export function spendingBreakdown(
  activity: DashboardActivityInput | null,
): SpendingBreakdownView {
  if (!activity) {
    return { status: "empty", message: "No spending recorded for this month." };
  }
  const selected = monthOf(activity, activity.reportingMonth);
  if (!selected || !measured(selected.transactions).spending) {
    return { status: "empty", message: "No spending recorded for this month." };
  }

  const grouped = spendingByCategory(selected.transactions);
  const slices = grouped.categories.filter(
    (category) => category.netCents > 0n,
  );
  if (slices.length === 0 || grouped.spendingCents <= 0n) {
    return {
      status: "empty",
      message: "Spending netted to zero after refunds.",
    };
  }

  const names = new Map(
    activity.buckets.map((bucket) => [bucket.id, bucket.name]),
  );
  const shown = slices.reduce((sum, category) => sum + category.netCents, 0n);
  const note =
    shown === grouped.spendingCents
      ? null
      : `Refunds were larger than spending in some categories, so those categories are not in the chart. Total spending after every refund is ${formatCents(grouped.spendingCents)}.`;

  return {
    status: "ready",
    total: formatCents(grouped.spendingCents),
    truncated: selected.truncated,
    note,
    slices: slices.map((category) => ({
      id: category.bucketId ?? "none",
      name: category.bucketId
        ? (names.get(category.bucketId) ?? "Unknown category")
        : "Uncategorized",
      amount: formatCents(category.netCents),
      percentLabel: formatShare(category.netCents, shown),
      percent: percentNumber(category.netCents, shown),
      href: ledgerHref({
        month: activity.reportingMonth,
        accountId: null,
        bucket: category.bucketId ?? "none",
        show: "all",
      }),
    })),
  };
}

function shortMonth(month: string, withYear: boolean): string {
  const [year, monthNumber] = month.split("-").map(Number);
  if (!year || !monthNumber) return month;
  return new Date(Date.UTC(year, monthNumber - 1, 1)).toLocaleDateString(
    "en-US",
    {
      month: "short",
      year: withYear ? "numeric" : undefined,
      timeZone: "UTC",
    },
  );
}

function barShare(amount: bigint, max: bigint): number {
  if (max <= 0n || amount <= 0n) return 0;
  return percentNumber(amount, max);
}

export function incomeExpenseSeries(
  activity: DashboardActivityInput | null,
): FlowSeriesView {
  if (!activity) {
    return {
      status: "empty",
      message: "Not enough recorded history to compare income and spending.",
    };
  }

  const measuredMonths = activity.months.filter((month) => {
    const flags = measured(month.transactions);
    return flags.income || flags.spending;
  });
  if (measuredMonths.length === 0) {
    return {
      status: "empty",
      message: "Not enough recorded history to compare income and spending.",
    };
  }

  const summaries = measuredMonths.map((month) => ({
    month: month.month,
    summary: summarizeMonthlyCashFlow(month.transactions),
  }));
  const max = summaries.reduce((highest, item) => {
    const local =
      item.summary.incomeCents > item.summary.spendingCents
        ? item.summary.incomeCents
        : item.summary.spendingCents;
    return local > highest ? local : highest;
  }, 0n);
  const years = new Set(measuredMonths.map((month) => month.month.slice(0, 4)));
  const withYear = years.size > 1;

  const months: FlowMonthView[] = summaries.map((item) => ({
    key: item.month,
    label: shortMonth(item.month, withYear),
    income: formatCents(item.summary.incomeCents),
    spending: formatCents(item.summary.spendingCents),
    net: formatCents(item.summary.netCashFlowCents),
    incomeShare: barShare(item.summary.incomeCents, max),
    spendingShare: barShare(item.summary.spendingCents, max),
  }));

  const summary = months
    .map(
      (month) =>
        `${month.label}: income ${month.income}, spending ${month.spending}, net ${month.net}`,
    )
    .join(". ");

  return {
    status: "actual",
    months,
    summary,
    truncated: measuredMonths.some((month) => month.truncated),
  };
}

export function upcomingBills(
  input: {
    bills: readonly FundedBill[];
    accounts: readonly FinancialAccountRecord[];
    schedules: readonly PayScheduleRecord[];
  } | null,
  today: string | null,
): UpcomingBillsView {
  if (!input || !today) {
    return { status: "empty", message: "No recurring bills yet." };
  }
  const view = buildBillsViewModel(input, today);
  const items = view.bills
    .filter((bill) => bill.isActive && bill.nextDueLabel)
    .map((bill) => {
      const source = input.bills.find((item) => item.id === bill.id);
      return {
        bill,
        dueOn: source ? nextBillDueDate(source, today) : "",
      };
    })
    .filter((item) => item.dueOn !== "")
    .sort((a, b) => (a.dueOn < b.dueOn ? -1 : a.dueOn > b.dueOn ? 1 : 0))
    .slice(0, 5)
    .map(({ bill }) => ({
      id: bill.id,
      name: bill.name,
      dueLabel: bill.nextDueLabel ?? "",
      amount: bill.amountLabel,
      estimateLabel: bill.isEstimate ? "Expected" : null,
      accountLabel: bill.accountLabel,
      statusLabel: bill.fundingLabel ?? "No payment status on file",
    }));

  if (items.length === 0) {
    return { status: "empty", message: "No recurring bills yet." };
  }
  return { status: "ready", items };
}
