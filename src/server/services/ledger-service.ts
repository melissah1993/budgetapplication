import type { LedgerFilter } from "@/lib/validation/ledger";
import {
  SupabaseAccountsRepository,
  type AccountsRepository,
} from "@/server/repositories/accounts-repository";
import {
  SupabaseBudgetsRepository,
  type BudgetsRepository,
} from "@/server/repositories/budgets-repository";
import {
  LEDGER_MONTH_LIMIT,
  SupabaseTransactionsRepository,
  type LedgerRecord,
  type TransactionsRepository,
} from "@/server/repositories/transactions-repository";
import type { AppSupabaseClient } from "@/server/supabase-client";
import type { FinancialAccountRecord } from "@/types/finance";

export interface LedgerBucketName {
  id: string;
  name: string;
  archived: boolean;
}

export interface LedgerData {
  /** First and last dates with transactions; null when there are none. */
  span: { first: string; last: string } | null;
  /** The filter with its month resolved; month null only when span is null. */
  filter: LedgerFilter;
  records: LedgerRecord[];
  /** The month has more rows than the ledger loads at once. */
  truncated: boolean;
  /** Every account, closed ones too, so old rows keep their account's name. */
  accounts: FinancialAccountRecord[];
  /** Active buckets, then archived ones, for names and the filter. */
  buckets: LedgerBucketName[];
}

/**
 * The transaction ledger (Phase 2): one month of the user's transactions,
 * filtered by account, bucket, and group. Read-only; recategorizing is
 * its own feature.
 */
export class LedgerService {
  constructor(
    private readonly transactions: Pick<
      TransactionsRepository,
      "getLedgerSpan" | "listLedgerMonth"
    >,
    private readonly accounts: Pick<AccountsRepository, "listAccounts">,
    private readonly budgets: Pick<
      BudgetsRepository,
      "listActiveBuckets" | "listArchivedBuckets"
    >,
  ) {}

  static withSupabaseClient(client: AppSupabaseClient): LedgerService {
    return new LedgerService(
      new SupabaseTransactionsRepository(client),
      new SupabaseAccountsRepository(client),
      new SupabaseBudgetsRepository(client),
    );
  }

  async view(userId: string, requested: LedgerFilter): Promise<LedgerData> {
    const [span, accounts, active, archived] = await Promise.all([
      this.transactions.getLedgerSpan(userId),
      this.accounts.listAccounts(userId),
      this.budgets.listActiveBuckets(userId),
      this.budgets.listArchivedBuckets(userId),
    ]);
    const buckets = [
      ...active.map((b) => ({ id: b.id, name: b.name, archived: false })),
      ...archived.map((b) => ({ id: b.id, name: b.name, archived: true })),
    ];

    if (!span) {
      return {
        span: null,
        filter: { ...requested, month: null },
        records: [],
        truncated: false,
        accounts,
        buckets,
      };
    }

    // The latest month with transactions, unless one was asked for.
    const month = requested.month ?? span.last.slice(0, 7);
    const filter = { ...requested, month };
    const rows = await this.transactions.listLedgerMonth(userId, {
      month,
      accountId: filter.accountId,
      bucket: filter.bucket,
      show: filter.show,
    });
    return {
      span,
      filter,
      records: rows.slice(0, LEDGER_MONTH_LIMIT),
      truncated: rows.length > LEDGER_MONTH_LIMIT,
      accounts,
      buckets,
    };
  }
}
