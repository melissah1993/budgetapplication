import { estimatePayoff } from "@/domain/debt/payoff";
import { isLinkableDebtAccount, type DebtType } from "@/domain/debt/record";
import type { DebtRecord } from "@/server/repositories/debts-repository";
import type { FinancialAccountRecord } from "@/types/finance";
import {
  formatBasisPoints,
  formatBasisPointsForInput,
  formatCents,
} from "@/lib/money/format";
import { centsToDollarInput } from "@/lib/money/parse";
import { DEBT_TYPE_OPTIONS, type DebtView, type DebtsViewModel } from "./types";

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

function payoffLabel(debt: DebtRecord, today: string): string | null {
  const estimate = estimatePayoff({
    balanceCents: debt.balanceCents,
    aprBasisPoints: debt.aprBasisPoints,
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

function debtView(
  debt: DebtRecord,
  accountName: string | null,
  today: string,
): DebtView {
  const inForce = [...debt.rates]
    .filter((rate) => rate.effectiveOn <= today)
    .sort((a, b) => (a.effectiveOn < b.effectiveOn ? 1 : -1))[0];
  const earlierRates = [...debt.rates]
    .filter((rate) => rate !== inForce)
    .sort((a, b) => (a.effectiveOn < b.effectiveOn ? 1 : -1))
    .map((rate) => ({
      effectiveOn: rate.effectiveOn,
      aprLabel: formatBasisPoints(rate.aprBasisPoints),
    }));

  return {
    id: debt.id,
    name: debt.name,
    typeLabel: typeLabel(debt.debtType),
    balanceLabel: formatCents(debt.balanceCents),
    minimumLabel: formatCents(debt.minimumPaymentCents),
    aprLabel: formatBasisPoints(debt.aprBasisPoints),
    accountLabel: accountName,
    paid: debt.paidOn !== null,
    active: debt.isActive,
    earlierRates,
    payoffLabel: payoffLabel(debt, today),
    form: {
      id: debt.id,
      name: debt.name,
      debtType: debt.debtType,
      balance: centsToDollarInput(debt.balanceCents),
      minimumPayment: centsToDollarInput(debt.minimumPaymentCents),
      apr: formatBasisPointsForInput(debt.aprBasisPoints),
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

export function buildDebtsViewModel(input: {
  debts: DebtRecord[];
  accounts: FinancialAccountRecord[];
  today: string;
}): DebtsViewModel {
  const names = new Map(
    input.accounts.map((account) => [account.id, account.name]),
  );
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
        input.today,
      ),
    ),
  };
}
