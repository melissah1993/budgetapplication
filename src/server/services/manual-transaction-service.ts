import {
  planManualEntry,
  type ManualEntryProblem,
} from "@/domain/cash-flow/manual-entry";
import type { ValidatedManualTransaction } from "@/lib/validation/manual-transaction";
import {
  SupabaseAccountsRepository,
  type AccountsRepository,
} from "@/server/repositories/accounts-repository";
import {
  SupabaseBudgetsRepository,
  type BudgetsRepository,
} from "@/server/repositories/budgets-repository";
import {
  SupabaseTransactionsRepository,
  TransactionNotFoundError,
  type TransactionsRepository,
} from "@/server/repositories/transactions-repository";
import type { AppSupabaseClient } from "@/server/supabase-client";

/** A manual entry breaks a rule; nothing was saved. */
export class ManualEntryRefusedError extends Error {
  constructor(readonly problem: ManualEntryProblem | "not_manual") {
    super("The manual entry was refused.");
    this.name = "ManualEntryRefusedError";
  }
}

/**
 * Transactions typed in by hand (rules.md Transactions #14). An entry is
 * checked against the user's open accounts and active buckets, then saved
 * as one row, or two linked rows for money moved between the user's own
 * accounts. A mistaken entry is voided, never deleted, so the correction
 * is audited like any other.
 */
export class ManualTransactionService {
  constructor(
    private readonly transactions: Pick<
      TransactionsRepository,
      "insertManualTransactions" | "findForVoid" | "correctTransactions"
    >,
    private readonly accounts: Pick<AccountsRepository, "listAccounts">,
    private readonly budgets: Pick<BudgetsRepository, "listActiveBuckets">,
    private readonly newId: () => string = () => crypto.randomUUID(),
  ) {}

  static withSupabaseClient(
    client: AppSupabaseClient,
  ): ManualTransactionService {
    return new ManualTransactionService(
      new SupabaseTransactionsRepository(client),
      new SupabaseAccountsRepository(client),
      new SupabaseBudgetsRepository(client),
    );
  }

  /** Saves the entry; returns how many rows were written. */
  async add(
    userId: string,
    entry: ValidatedManualTransaction,
    today: string,
  ): Promise<number> {
    const [accounts, buckets] = await Promise.all([
      this.accounts.listAccounts(userId),
      this.budgets.listActiveBuckets(userId),
    ]);
    const plan = planManualEntry(entry, {
      accounts: accounts.filter((account) => account.closedAt === null),
      activeBucketIds: new Set(buckets.map((bucket) => bucket.id)),
      today,
    });
    if (!plan.ok) throw new ManualEntryRefusedError(plan.problem);

    const ids = { from: this.newId(), to: this.newId() };
    await this.transactions.insertManualTransactions(
      userId,
      plan.rows.map((row) => ({
        id: ids[row.side],
        accountId: row.accountId,
        transactionType: row.transactionType,
        amountCents: row.amountCents,
        occurredOn: row.occurredOn,
        description: row.description,
        bucketId: row.bucketId,
        transferPairId: row.pairedWith ? ids[row.pairedWith] : null,
      })),
    );
    return plan.rows.length;
  }

  /**
   * Voids an entry typed in by hand, and the other side of a movement with
   * it. A voided row stays in the ledger and never counts
   * (rules.md Transactions #9); the database audits the change.
   */
  async void(userId: string, id: string): Promise<number> {
    const row = await this.transactions.findForVoid(userId, id);
    if (!row) throw new TransactionNotFoundError();
    if (row.source !== "manual")
      throw new ManualEntryRefusedError("not_manual");
    if (row.status === "void") return 0;
    const ids = row.transferPairId ? [row.id, row.transferPairId] : [row.id];
    return this.transactions.correctTransactions(ids, { status: "void" }, null);
  }
}
