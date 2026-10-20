import type { AccountGroup } from "@/domain/accounts/account-roles";
import type { AccountRole, AccountType } from "@/types/finance";

export const feature = "accounts" as const;

/**
 * UI-facing shapes for the Accounts screen. Money is already formatted; the
 * view renders these and computes nothing.
 */

/** The account form's fields, as text, for creating or editing an account. */
export interface AccountFormValues {
  id: string | null;
  name: string;
  accountType: AccountType;
  role: AccountRole;
  institutionName: string;
  /** Four digits or empty. */
  lastFour: string;
  /** Signed amount as typed text, e.g. "1250" or "-40.25". */
  balance: string;
}

export interface AccountRowView {
  id: string;
  name: string;
  typeLabel: string;
  roleLabel: string;
  institution: string | null;
  /** e.g. "•••• 1234", or null when no digits were given. */
  masked: string | null;
  /** e.g. "$1,250.00", or "$3,400.00 owed" for a debt. */
  balanceLabel: string;
  /** e.g. "Balance as of Oct 15, 2026", or that it was never confirmed. */
  balanceDateLabel: string;
  form: AccountFormValues;
}

export interface AccountGroupView {
  group: AccountGroup;
  label: string;
  description: string;
  /** The group's own total; debts read as an amount owed. */
  totalLabel: string;
  accounts: AccountRowView[];
}

export interface ClosedAccountView {
  id: string;
  name: string;
  typeLabel: string;
  closedOn: string;
}

export interface AccountsViewModel {
  groups: AccountGroupView[];
  closed: ClosedAccountView[];
}

export interface AccountOption<T extends string> {
  value: T;
  label: string;
}
