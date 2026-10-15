import {
  summarizeAccounts,
  type AccountsOverview,
} from "@/domain/accounts/account-roles";
import type { ValidatedAccountForm } from "@/lib/validation/account";
import {
  AccountNotFoundError,
  SupabaseAccountsRepository,
  type AccountsRepository,
} from "@/server/repositories/accounts-repository";
import type { AppSupabaseClient } from "@/server/supabase-client";

export type { AccountsOverview };

/**
 * Where money lives: reading accounts, and creating, editing, closing, and
 * reopening them. There is no delete — closed accounts remain in history
 * (rules.md Accounts #4).
 */
export class AccountsService {
  constructor(private readonly accounts: AccountsRepository) {}

  static withSupabaseClient(client: AppSupabaseClient): AccountsService {
    return new AccountsService(new SupabaseAccountsRepository(client));
  }

  async overview(userId: string): Promise<AccountsOverview> {
    const accounts = await this.accounts.listAccounts(userId);
    return {
      groups: summarizeAccounts(accounts),
      closed: accounts.filter((account) => account.closedAt !== null),
    };
  }

  /**
   * Creates an account or edits one. A balance, when given, becomes the
   * confirmed balance as of now and is kept in history; on an edit, no
   * balance leaves it — and the date it was confirmed — unchanged.
   */
  async saveAccount(
    userId: string,
    input: ValidatedAccountForm,
  ): Promise<string> {
    if (input.id !== null) {
      const existing = await this.accounts.getAccount(userId, input.id);
      if (!existing || existing.closedAt !== null) {
        throw new AccountNotFoundError();
      }
    }

    return this.accounts.saveAccount({
      id: input.id,
      name: input.name,
      accountType: input.accountType,
      role: input.role,
      institutionName: input.institutionName,
      maskedIdentifier: input.lastFour,
      balanceCents: input.balance,
    });
  }

  async setClosed(
    userId: string,
    accountId: string,
    closed: boolean,
  ): Promise<void> {
    const existing = await this.accounts.getAccount(userId, accountId);
    if (!existing || (existing.closedAt !== null) === closed) {
      throw new AccountNotFoundError();
    }
    await this.accounts.setAccountClosed(accountId, closed);
  }
}
