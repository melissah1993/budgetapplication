import { estimatePayoff } from "@/domain/debt/payoff";
import { getPromotionalBalanceWarnings } from "@/domain/debt/promotions";
import {
  aprInForce,
  isLinkableDebtAccount,
  type AprRate,
  type DebtType,
} from "@/domain/debt/record";
import type { DebtRecord } from "@/server/repositories/debts-repository";
import type { PromotionRecord } from "@/server/repositories/debt-promotions-repository";
import type {
  FinancialAccountRecord,
  PromotionalBalanceWarning,
} from "@/types/finance";
import { formatIsoMonthDay } from "@/lib/dates/format";
import {
  formatBasisPoints,
  formatBasisPointsForInput,
  formatCents,
} from "@/lib/money/format";
import { centsToDollarInput } from "@/lib/money/parse";
import {
  DEBT_TYPE_OPTIONS,
  type DebtView,
  type DebtsViewModel,
  type PromotionFormValues,
  type PromotionView,
} from "./types";

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const typeLabel = (type: DebtType) =>
  DEBT_TYPE_OPTIONS.find((option) => option.value === type)?.label ?? "Other";

function monthYear(isoDate: string): string {
  const [year, month] = isoDate.split("-");
  return `${MONTHS[Number(month) - 1]} ${year}`;
}

function payoffLabel(
  debt: DebtRecord,
  aprBasisPoints: number,
  today: string,
): string | null {
  const estimate = estimatePayoff({
    balanceCents: debt.balanceCents,
    aprBasisPoints,
    paymentCents: debt.minimumPaymentCents,
    asOfDate: today,
  });
  if (estimate.status === "paid") return null;
  if (estimate.status === "never") {
    if (estimate.reason === "beyond_horizon") {
      return "This payment does not pay the debt off within 100 years, so no payoff date is shown. This is a projection, and it assumes the payment and today's rate stay the same, with no new charges.";
    }
    return `This payment does not cover the month's interest (${formatCents(estimate.monthlyInterestCents)}), so it does not pay this debt off. No payoff date is shown. This is a projection, and it assumes the payment and today's rate stay the same, with no new charges.`;
  }
  const monthWord = estimate.months === 1 ? "month" : "months";
  return `Estimated payoff in ${estimate.months} ${monthWord} (${monthYear(estimate.payoffDate)}), about ${formatCents(estimate.totalInterestCents)} in interest, if the ${formatCents(debt.minimumPaymentCents)} payment and today's rate stay the same and there are no new charges.`;
}

function warningCopy(warning: PromotionalBalanceWarning): {
  warningLabel: string;
  warningStatus: PromotionView["warningStatus"];
  warningBadge: string;
} {
  const amount = formatCents(warning.balanceCents);
  const date = formatIsoMonthDay(warning.expiresOn);
  const warningStatus =
    warning.severity === "critical"
      ? "danger"
      : warning.severity === "warning"
        ? "warning"
        : "info";
  if (warning.daysUntilExpiration < 0) {
    const days = Math.abs(warning.daysUntilExpiration);
    const word = days === 1 ? "day" : "days";
    return {
      warningLabel: `Deferred interest on ${amount} ended ${days} ${word} ago (${date}).`,
      warningStatus,
      warningBadge: "Deferred interest ended",
    };
  }
  if (warning.daysUntilExpiration === 0) {
    return {
      warningLabel: `Deferred interest on ${amount} ends today (${date}).`,
      warningStatus,
      warningBadge: "7-day warning",
    };
  }
  const word = warning.daysUntilExpiration === 1 ? "day" : "days";
  return {
    warningLabel: `Deferred interest on ${amount} ends in ${warning.daysUntilExpiration} ${word}, inside the ${warning.thresholdDays}-day warning, on ${date}.`,
    warningStatus,
    warningBadge: `${warning.thresholdDays}-day warning`,
  };
}

function promotionView(
  promotion: PromotionRecord,
  debtName: string,
  today: string,
): PromotionView {
  const throughLabel = formatIsoMonthDay(promotion.expiresOn);
  const kind = promotion.isDeferredInterest
    ? "Deferred-interest balance"
    : "Promotional balance";
  const warning = getPromotionalBalanceWarnings(
    [
      {
        id: promotion.id,
        debtId: promotion.debtId,
        debtName,
        balanceCents: promotion.balanceCents,
        expiresOn: promotion.expiresOn,
        isDeferredInterest: promotion.isDeferredInterest,
      },
    ],
    today,
  )[0];
  const copy = warning ? warningCopy(warning) : null;
  return {
    id: promotion.id,
    balanceLabel: `${kind} ${formatCents(promotion.balanceCents)} through ${throughLabel}`,
    warningLabel: copy?.warningLabel ?? null,
    warningStatus: copy?.warningStatus ?? "info",
    warningBadge: copy?.warningBadge ?? "",
    throughLabel,
    form: {
      id: promotion.id,
      debtId: promotion.debtId,
      balance: centsToDollarInput(promotion.balanceCents),
      expiresOn: promotion.expiresOn,
      isDeferredInterest: promotion.isDeferredInterest,
    },
  };
}

function debtView(
  debt: DebtRecord,
  accountName: string | null,
  promotions: PromotionRecord[],
  today: string,
): DebtView {
  const aprBasisPoints = aprInForce(
    debt.rates,
    debt.storedAprBasisPoints,
    today,
  );
  const newestFirst = [...debt.rates].sort((a, b) =>
    a.effectiveOn < b.effectiveOn ? 1 : -1,
  );
  // When every rate is still ahead, the earliest one stands in for today.
  const inForce =
    newestFirst.find((rate) => rate.effectiveOn <= today) ??
    newestFirst[newestFirst.length - 1];
  const rateView = (rate: AprRate) => ({
    effectiveOn: rate.effectiveOn,
    aprLabel: formatBasisPoints(rate.aprBasisPoints),
  });
  const earlierRates = newestFirst
    .filter((rate) => rate !== inForce && rate.effectiveOn <= today)
    .map(rateView);
  const scheduledRates = newestFirst
    .filter((rate) => rate !== inForce && rate.effectiveOn > today)
    .reverse()
    .map(rateView);

  return {
    id: debt.id,
    name: debt.name,
    typeLabel: typeLabel(debt.debtType),
    balanceLabel: formatCents(debt.balanceCents),
    minimumLabel: formatCents(debt.minimumPaymentCents),
    aprLabel: formatBasisPoints(aprBasisPoints),
    accountLabel: accountName,
    paid: debt.paidOn !== null,
    active: debt.isActive,
    earlierRates,
    scheduledRates,
    payoffLabel: payoffLabel(debt, aprBasisPoints, today),
    promotions: promotions.map((promotion) =>
      promotionView(promotion, debt.name, today),
    ),
    form: {
      id: debt.id,
      name: debt.name,
      debtType: debt.debtType,
      balance: centsToDollarInput(debt.balanceCents),
      minimumPayment: centsToDollarInput(debt.minimumPaymentCents),
      apr: formatBasisPointsForInput(aprBasisPoints),
      effectiveOn: today,
      accountId: debt.accountId,
      markPaid: debt.paidOn !== null,
    },
  };
}

export function emptyDebtForm(today: string) {
  return {
    id: null,
    name: "",
    debtType: "revolving" as const,
    balance: "",
    minimumPayment: "",
    apr: "",
    effectiveOn: today,
    accountId: null,
    markPaid: false,
  };
}

export function emptyPromotionForm(debtId: string): PromotionFormValues {
  return {
    id: null,
    debtId,
    balance: "",
    expiresOn: "",
    isDeferredInterest: true,
  };
}

export function buildDebtsViewModel(input: {
  debts: DebtRecord[];
  accounts: FinancialAccountRecord[];
  promotions?: PromotionRecord[];
  today: string;
}): DebtsViewModel {
  const names = new Map(
    input.accounts.map((account) => [account.id, account.name]),
  );
  const promotions = input.promotions ?? [];
  return {
    today: input.today,
    accountOptions: input.accounts
      .filter(
        (account) =>
          account.closedAt === null &&
          isLinkableDebtAccount(account.accountType),
      )
      .map((account) => ({ value: account.id, label: account.name })),
    debts: input.debts.map((debt) =>
      debtView(
        debt,
        debt.accountId ? (names.get(debt.accountId) ?? null) : null,
        promotions.filter((promotion) => promotion.debtId === debt.id),
        input.today,
      ),
    ),
  };
}
