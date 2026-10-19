import { isSpendableAccount } from "@/domain/cash-flow/safe-to-spend";
import type {
  AccountRole,
  AccountType,
  FinancialAccountRecord,
  MoneyCents,
} from "@/types/finance";

const LIABILITY_TYPES = new Set<AccountType>([
  "credit_card",
  "loan",
  "mortgage",
]);
const INVESTMENT_TYPES = new Set<AccountType>(["investment", "retirement"]);

const CASH_ROLES: readonly AccountRole[] = [
  "spending",
  "bills",
  "reserve",
  "emergency",
  "external_bill_pay",
];
const ALL_ROLES: readonly AccountRole[] = [...CASH_ROLES, "debt", "investment"];

/** A debt: its balance is an amount owed, never money available. */
export function isLiabilityType(accountType: AccountType): boolean {
  return LIABILITY_TYPES.has(accountType);
}

/**
 * The roles an account of this type may have. The database enforces the same
 * rule (`account_role_fits_type`); keep the two in step.
 */
export function rolesForType(accountType: AccountType): readonly AccountRole[] {
  if (LIABILITY_TYPES.has(accountType)) return ["debt"];
  if (INVESTMENT_TYPES.has(accountType)) return ["investment"];
  if (accountType === "other") return ALL_ROLES;
  return CASH_ROLES;
}

export function accountRoleFitsType(
  role: AccountRole,
  accountType: AccountType,
): boolean {
  return rolesForType(accountType).includes(role);
}

/** The role a new account of this type starts with. */
export function defaultRoleForType(accountType: AccountType): AccountRole {
  if (LIABILITY_TYPES.has(accountType)) return "debt";
  if (INVESTMENT_TYPES.has(accountType)) return "investment";
  if (accountType === "savings" || accountType === "hysa") return "reserve";
  return "spending";
}

/**
 * The role after the type changes. Until the user picks a role themselves,
 * it follows the type (a new Savings account is Reserve, not the Spending a
 * new Checking account starts with). A role they chose is kept while it
 * still fits the new type.
 */
export function roleAfterTypeChange(
  role: AccountRole,
  roleChosen: boolean,
  nextType: AccountType,
): AccountRole {
  return roleChosen && rolesForType(nextType).includes(role)
    ? role
    : defaultRoleForType(nextType);
}

/**
 * How the Accounts screen sorts money, answering "where is my money and what
 * can I use?" (ui-tracking.md, Accounts).
 *
 * - `spendable`: counts toward Safe to Spend, by the same predicate it uses.
 * - `protected`: emergency savings, never spendable (rules.md Accounts #3).
 * - `other_cash`: cash and savings that are not spendable by that predicate.
 * - `debt`: amounts owed. Never added to cash; available credit is not cash.
 * - `investment`: investments and retirement, not liquid.
 */
export type AccountGroup =
  "spendable" | "protected" | "other_cash" | "debt" | "investment";

export function accountGroup(account: FinancialAccountRecord): AccountGroup {
  if (account.role === "emergency") return "protected";
  if (isLiabilityType(account.accountType) || account.role === "debt") {
    return "debt";
  }
  if (
    INVESTMENT_TYPES.has(account.accountType) ||
    account.role === "investment"
  ) {
    return "investment";
  }
  return isSpendableAccount({
    accountId: account.id,
    accountType: account.accountType,
    balanceCents: account.balanceCents,
    isEmergencySavings: false,
  })
    ? "spendable"
    : "other_cash";
}

export interface AccountGroupSummary {
  group: AccountGroup;
  accounts: FinancialAccountRecord[];
  /** Sum of balances in the group. Debts are owed amounts and are never netted against cash. */
  totalCents: MoneyCents;
}

const GROUP_ORDER: readonly AccountGroup[] = [
  "spendable",
  "protected",
  "other_cash",
  "debt",
  "investment",
];

/**
 * Open accounts grouped for display, each group with its own total. There is
 * deliberately no grand total: adding what is owed to what is held would be
 * net worth, which is not this screen's question.
 */
export function summarizeAccounts(
  accounts: FinancialAccountRecord[],
): AccountGroupSummary[] {
  return GROUP_ORDER.map((group) => {
    const members = accounts.filter(
      (account) => account.closedAt === null && accountGroup(account) === group,
    );
    return {
      group,
      accounts: members,
      totalCents: members.reduce(
        (sum, account) => sum + account.balanceCents,
        0n,
      ),
    };
  }).filter((summary) => summary.accounts.length > 0);
}

/** Every account, open accounts grouped and closed ones kept in history. */
export interface AccountsOverview {
  /** Open accounts, grouped, each group with its own total. */
  groups: AccountGroupSummary[];
  /** Closed accounts, kept in history (rules.md Accounts #4). */
  closed: FinancialAccountRecord[];
}
