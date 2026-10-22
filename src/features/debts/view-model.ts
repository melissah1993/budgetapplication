import {
  aprInForce,
  isLinkableDebtAccount,
  type AprRate,
  type DebtType,
} from "@/domain/debt/record";
import type { DebtRecord } from "@/server/repositories/debts-repository";
import type { FinancialAccountRecord } from "@/types/finance";
import {
  formatBasisPoints,
  formatBasisPointsForInput,
  formatCents,
} from "@/lib/money/format";
import { centsToDollarInput } from "@/lib/money/parse";
import { DEBT_TYPE_OPTIONS, type DebtView, type DebtsViewModel } from "./types";

const typeLabel = (type: DebtType) =>
  DEBT_TYPE_OPTIONS.find((option) => option.value === type)?.label ?? "Other";

function debtView(
  debt: DebtRecord,
  accountName: string | null,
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
