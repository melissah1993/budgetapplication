import { isLiabilityType } from "@/domain/accounts/account-roles";
import { normalizeMerchant } from "@/domain/categorization/normalize-merchant";
import {
  correctionProblem,
  type CorrectionProblem,
} from "@/domain/cash-flow/corrections";
import { ledgerDirection } from "@/domain/cash-flow/ledger";
import type { CorrectionInput } from "@/lib/validation/correction";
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
import type { Json } from "@/types/database";

/** A requested correction breaks a rule; nothing was changed. */
export class CorrectionNotAllowedError extends Error {
  constructor(readonly problem: CorrectionProblem | "no_merchant") {
    super("The correction is not allowed.");
    this.name = "CorrectionNotAllowedError";
  }
}

/**
 * Corrects transactions from the ledger (rules.md Transactions #12;
 * US-032, US-151). Every row is checked here first, for a clear message;
 * the database checks the same rules again and audits each change.
 */
export class CorrectionService {
  constructor(
    private readonly transactions: Pick<
      TransactionsRepository,
      "listForCorrection" | "correctTransactions"
    >,
    private readonly accounts: Pick<AccountsRepository, "listAccounts">,
    private readonly budgets: Pick<BudgetsRepository, "listActiveBuckets">,
  ) {}

  static withSupabaseClient(client: AppSupabaseClient): CorrectionService {
    return new CorrectionService(
      new SupabaseTransactionsRepository(client),
      new SupabaseAccountsRepository(client),
      new SupabaseBudgetsRepository(client),
    );
  }

  async correct(userId: string, input: CorrectionInput): Promise<number> {
    const ids = [...new Set(input.ids)];
    const [rows, accounts, buckets] = await Promise.all([
      this.transactions.listForCorrection(userId, ids),
      this.accounts.listAccounts(userId),
      this.budgets.listActiveBuckets(userId),
    ]);
    if (rows.length !== ids.length) throw new TransactionNotFoundError();

    const liability = new Map(
      accounts.map((a) => [a.id.toLowerCase(), isLiabilityType(a.accountType)]),
    );
    const active = new Set(buckets.map((b) => b.id));
    for (const row of rows) {
      const problem = correctionProblem(
        {
          transactionType: row.transactionType,
          direction: ledgerDirection(
            row.transactionType,
            liability.get(row.accountId.toLowerCase()) ?? false,
          ),
          paired: row.transferPairId !== null,
          bucketId: row.bucketId,
        },
        { transactionType: input.transactionType, bucketId: input.bucketId },
        active,
      );
      if (problem) throw new CorrectionNotAllowedError(problem);
    }

    const changes: Record<string, Json> = {};
    if (input.bucketId !== undefined) changes.bucket_id = input.bucketId;
    if (input.transactionType !== undefined) {
      changes.transaction_type = input.transactionType;
    }
    if (input.reviewed !== undefined) {
      changes.status = input.reviewed ? "settled" : "pending_categorization";
    }
    if (input.countsTowardSpending !== undefined) {
      changes.is_excluded_from_spending = !input.countsTowardSpending;
    }

    // The rule matches the merchant key, as rules remembered during
    // onboarding do, so store numbers and prefixes don't defeat it.
    let rule: Json | null = null;
    if (input.remember && typeof input.bucketId === "string") {
      const key = normalizeMerchant(rows[0]!.rawDescription ?? "").key;
      if (key.length < 3) throw new CorrectionNotAllowedError("no_merchant");
      rule = { match_pattern: key, bucket_id: input.bucketId };
    }

    return this.transactions.correctTransactions(ids, changes, rule);
  }
}
