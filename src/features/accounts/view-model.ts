import {
  accountGroup,
  defaultRoleForType,
  isLiabilityType,
  rolesForType,
  type AccountGroup,
  type AccountsOverview,
} from "@/domain/accounts/account-roles";
import { formatIsoDate } from "@/lib/dates/format";
import { formatCents } from "@/lib/money/format";
import { centsToDollarInput } from "@/lib/money/parse";
import type {
  AccountRole,
  AccountType,
  FinancialAccountRecord,
} from "@/types/finance";
import type {
  AccountFormValues,
  AccountGroupView,
  AccountOption,
  AccountRowView,
  AccountsViewModel,
} from "./types";

/** Page description, shared by the screen and its loading and empty states. */
export const ACCOUNTS_DESCRIPTION =
  "Where your money is, which of it you can spend, and what you owe.";

const TYPE_LABELS: Record<AccountType, string> = {
  checking: "Checking",
  savings: "Savings",
  hysa: "High-yield savings",
  credit_card: "Credit card",
  loan: "Loan",
  mortgage: "Mortgage",
  investment: "Investment",
  retirement: "Retirement",
  cash: "Cash",
  other: "Other",
};

const ROLE_LABELS: Record<AccountRole, string> = {
  spending: "Spending",
  bills: "Bills",
  reserve: "Reserve",
  emergency: "Emergency savings",
  external_bill_pay: "External bill pay",
  debt: "Debt",
  investment: "Investment",
};

const GROUP_TEXT: Record<AccountGroup, { label: string; description: string }> =
  {
    spendable: {
      label: "Spendable cash",
      description: "Checking and cash. Counts toward Safe to Spend.",
    },
    protected: {
      label: "Protected savings",
      description: "Emergency savings. Never counted as spendable.",
    },
    other_cash: {
      label: "Other cash and savings",
      description: "Savings and reserves. Not counted toward Safe to Spend.",
    },
    debt: {
      label: "Debts",
      description: "Amounts owed. Available credit is never counted as cash.",
    },
    investment: {
      label: "Investments and retirement",
      description: "Not counted as cash.",
    },
  };

const TYPE_ORDER: AccountType[] = [
  "checking",
  "savings",
  "hysa",
  "cash",
  "credit_card",
  "loan",
  "mortgage",
  "investment",
  "retirement",
  "other",
];

export function accountTypeOptions(): AccountOption<AccountType>[] {
  return TYPE_ORDER.map((value) => ({ value, label: TYPE_LABELS[value] }));
}

/** Only the roles that fit the type; the server enforces the same rule. */
export function accountRoleOptions(
  accountType: AccountType,
): AccountOption<AccountRole>[] {
  return rolesForType(accountType).map((value) => ({
    value,
    label: ROLE_LABELS[value],
  }));
}

export function emptyAccountForm(): AccountFormValues {
  return {
    id: null,
    name: "",
    accountType: "checking",
    role: defaultRoleForType("checking"),
    institutionName: "",
    lastFour: "",
    balance: "",
  };
}

/** Signed cents as the text the balance field holds. */
function balanceInput(cents: bigint): string {
  return cents < 0n
    ? `-${centsToDollarInput(-cents)}`
    : centsToDollarInput(cents);
}

function toRow(account: FinancialAccountRecord): AccountRowView {
  const amount = formatCents(account.balanceCents);
  return {
    id: account.id,
    name: account.name,
    typeLabel: TYPE_LABELS[account.accountType],
    roleLabel: ROLE_LABELS[account.role],
    institution: account.institutionName,
    masked: account.maskedIdentifier
      ? `•••• ${account.maskedIdentifier}`
      : null,
    balanceLabel: isLiabilityType(account.accountType)
      ? `${amount} owed`
      : amount,
    balanceDateLabel: account.balanceAsOf
      ? `Balance as of ${formatIsoDate(account.balanceAsOf.slice(0, 10))}`
      : "Balance not confirmed yet",
    form: {
      id: account.id,
      name: account.name,
      accountType: account.accountType,
      role: account.role,
      institutionName: account.institutionName ?? "",
      lastFour: account.maskedIdentifier ?? "",
      balance: balanceInput(account.balanceCents),
    },
  };
}

export function buildAccountsViewModel(
  overview: AccountsOverview,
): AccountsViewModel {
  const groups: AccountGroupView[] = overview.groups.map((summary) => {
    const total = formatCents(summary.totalCents);
    return {
      group: summary.group,
      ...GROUP_TEXT[summary.group],
      totalLabel: summary.group === "debt" ? `${total} owed` : total,
      accounts: summary.accounts.map(toRow),
    };
  });

  return {
    groups,
    closed: overview.closed.map((account) => ({
      id: account.id,
      name: account.name,
      typeLabel: TYPE_LABELS[account.accountType],
      closedOn: account.closedAt
        ? formatIsoDate(account.closedAt.slice(0, 10))
        : "",
    })),
  };
}

/** The group an account would land in, for the form's explanation. */
export function groupLabelFor(type: AccountType, role: AccountRole): string {
  // Explicit keys, not shorthand: Next's production minifier inlines this
  // function into the form and once left a shorthand key pointing at a
  // parameter name it had renamed.
  const group = accountGroup({
    id: "",
    name: "",
    accountType: type,
    role: role,
    institutionName: null,
    maskedIdentifier: null,
    balanceCents: 0n,
    balanceAsOf: null,
    closedAt: null,
    source: "manual",
  });
  return GROUP_TEXT[group].label;
}
