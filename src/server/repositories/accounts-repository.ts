import type {
  AccountBalance,
  AccountRole,
  AccountType,
  FinancialAccountRecord,
  MoneyCents,
  RecordSource,
} from "@/types/finance";
import { toDbCents } from "@/lib/money/serialize";
import type { AppSupabaseClient } from "@/server/supabase-client";

/** No such account for this user in the state the operation needs. */
export class AccountNotFoundError extends Error {
  constructor() {
    super("Account not found.");
    this.name = "AccountNotFoundError";
  }
}

/** The database refused a role that does not fit the account type. */
export class AccountRoleMismatchError extends Error {
  constructor() {
    super("That role doesn't fit this type of account.");
    this.name = "AccountRoleMismatchError";
  }
}

const NO_DATA_FOUND = "P0002";
const CHECK_VIOLATION = "23514";

function accountWriteError(code: string | undefined, fallback: string): Error {
  if (code === NO_DATA_FOUND) return new AccountNotFoundError();
  if (code === CHECK_VIOLATION) return new AccountRoleMismatchError();
  return new Error(fallback);
}

const ACCOUNT_COLUMNS =
  "id, name, account_type, role, institution_name, masked_identifier, current_balance_cents, balance_as_of, closed_at, source";

/** One account and, optionally, a newly confirmed balance, saved together. */
export interface AccountSave {
  /** Null creates an account; an id edits that account. */
  id: string | null;
  name: string;
  accountType: AccountType;
  role: AccountRole;
  institutionName: string | null;
  maskedIdentifier: string | null;
  /** Null leaves the balance and its date unchanged (edits only). */
  balanceCents: MoneyCents | null;
}

/**
 * Persistence boundary for financial accounts. Domain logic and components
 * must never query Supabase directly (docs/architecture.md) — they depend on
 * this interface instead, so the data source can be swapped or faked in tests.
 */
export interface AccountsRepository {
  listSpendableBalances(userId: string): Promise<AccountBalance[]>;
  /** Every account, open and closed, in a stable order. */
  listAccounts(userId: string): Promise<FinancialAccountRecord[]>;
  getAccount(
    userId: string,
    accountId: string,
  ): Promise<FinancialAccountRecord | null>;
  /**
   * Creates or edits an account in one transaction; a given balance is dated
   * now and kept as a snapshot. Returns the account id. The owner is the
   * authenticated session.
   */
  saveAccount(input: AccountSave): Promise<string>;
  /** Closes or reopens an account and records it. */
  setAccountClosed(accountId: string, closed: boolean): Promise<void>;
}

function toAccountRecord(row: {
  id: string;
  name: string;
  account_type: AccountType;
  role: AccountRole;
  institution_name: string | null;
  masked_identifier: string | null;
  current_balance_cents: number;
  balance_as_of: string | null;
  closed_at: string | null;
  source: RecordSource;
}): FinancialAccountRecord {
  return {
    id: row.id,
    name: row.name,
    accountType: row.account_type,
    role: row.role,
    institutionName: row.institution_name,
    maskedIdentifier: row.masked_identifier,
    balanceCents: BigInt(row.current_balance_cents),
    balanceAsOf: row.balance_as_of,
    closedAt: row.closed_at,
    source: row.source,
  };
}

export class SupabaseAccountsRepository implements AccountsRepository {
  constructor(private readonly client: AppSupabaseClient) {}

  async listSpendableBalances(userId: string): Promise<AccountBalance[]> {
    const { data, error } = await this.client
      .from("financial_accounts")
      .select(
        "id, name, account_type, current_balance_cents, balance_as_of, is_emergency_savings",
      )
      .eq("user_id", userId)
      .eq("is_active", true);

    if (error) {
      throw new Error("Failed to load financial accounts.");
    }

    // Supabase generates `bigint` columns as `number`; convert at this
    // boundary so bigint never leaks out of the persistence layer un-mapped
    // and domain code never has to think about the DB's numeric type.
    return (data ?? []).map((row) => ({
      accountId: row.id,
      name: row.name,
      balanceCents: BigInt(row.current_balance_cents),
      balanceAsOf: row.balance_as_of,
      isEmergencySavings: row.is_emergency_savings,
      accountType: row.account_type,
    }));
  }

  async listAccounts(userId: string): Promise<FinancialAccountRecord[]> {
    const { data, error } = await this.client
      .from("financial_accounts")
      .select(ACCOUNT_COLUMNS)
      .eq("user_id", userId)
      .order("name", { ascending: true })
      .order("created_at", { ascending: true });

    if (error) {
      throw new Error("Failed to load financial accounts.");
    }
    return (data ?? []).map(toAccountRecord);
  }

  async getAccount(
    userId: string,
    accountId: string,
  ): Promise<FinancialAccountRecord | null> {
    const { data, error } = await this.client
      .from("financial_accounts")
      .select(ACCOUNT_COLUMNS)
      .eq("user_id", userId)
      .eq("id", accountId)
      .maybeSingle();

    if (error) {
      throw new Error("Failed to load financial account.");
    }
    return data ? toAccountRecord(data) : null;
  }

  async saveAccount(input: AccountSave): Promise<string> {
    const { data, error } = await this.client.rpc("save_financial_account", {
      p_name: input.name,
      p_account_type: input.accountType,
      p_role: input.role,
      ...(input.institutionName === null
        ? {}
        : { p_institution_name: input.institutionName }),
      ...(input.maskedIdentifier === null
        ? {}
        : { p_masked_identifier: input.maskedIdentifier }),
      ...(input.balanceCents === null
        ? {}
        : { p_balance_cents: toDbCents(input.balanceCents) }),
      ...(input.id === null ? {} : { p_account_id: input.id }),
    });

    if (error || !data) {
      throw accountWriteError(error?.code, "Failed to save account.");
    }
    return data;
  }

  async setAccountClosed(accountId: string, closed: boolean): Promise<void> {
    const { error } = await this.client.rpc("set_financial_account_closed", {
      p_account_id: accountId,
      p_closed: closed,
    });

    if (error) {
      throw accountWriteError(error.code, "Failed to update account.");
    }
  }
}
