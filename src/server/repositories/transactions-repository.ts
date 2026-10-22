import {
  LEDGER_GROUP_TYPES,
  type LedgerGroup,
} from "@/domain/cash-flow/ledger";
import type { AppSupabaseClient } from "@/server/supabase-client";
import type { Json } from "@/types/database";
import type {
  RecordSource,
  TransactionStatus,
  TransactionType,
} from "@/types/finance";

/** Most rows one month's ledger loads; a month past it says so. */
export const LEDGER_MONTH_LIMIT = 2000;

/** One ledger row: what the screen shows, nothing it doesn't. */
export interface LedgerRecord {
  id: string;
  accountId: string;
  bucketId: string | null;
  transactionType: TransactionType;
  status: TransactionStatus;
  amountCents: bigint;
  /** YYYY-MM-DD: the bank's calendar date. */
  occurredOn: string;
  description: string | null;
  rawDescription: string | null;
  isExcludedFromSpending: boolean;
  /** The other side of a matched transfer or payment, if any. */
  transferPairId: string | null;
  source: RecordSource;
}

export interface LedgerQuery {
  /** YYYY-MM. */
  month: string;
  accountId: string | null;
  /** A bucket id, "none", or null for any. */
  bucket: string | null;
  show: LedgerGroup;
}

export interface TransactionsRepository {
  /** The first and last dates with transactions, or null when there are none. */
  getLedgerSpan(
    userId: string,
  ): Promise<{ first: string; last: string } | null>;
  /** One month's rows, newest first, at most `LEDGER_MONTH_LIMIT + 1`. */
  listLedgerMonth(userId: string, query: LedgerQuery): Promise<LedgerRecord[]>;
  /** The user's rows with these ids, as a correction needs them. */
  listForCorrection(
    userId: string,
    ids: readonly string[],
  ): Promise<CorrectionTarget[]>;
  /** Every pending row. Safe to Spend decides which of them hold cash. */
  listPending(userId: string): Promise<PendingCashMovementRecord[]>;
  /** Applies one change to every row, in one transaction; returns the count. */
  correctTransactions(
    ids: readonly string[],
    changes: Json,
    rule: Json | null,
  ): Promise<number>;
}

export interface PendingCashMovementRecord {
  accountId: string;
  transactionType: TransactionType;
  amountCents: bigint;
}

export interface CorrectionTarget {
  id: string;
  accountId: string;
  bucketId: string | null;
  transactionType: TransactionType;
  status: TransactionStatus;
  transferPairId: string | null;
  rawDescription: string | null;
}

/** A row in the correction is missing or is another user's. */
export class TransactionNotFoundError extends Error {
  constructor() {
    super("Transaction not found.");
    this.name = "TransactionNotFoundError";
  }
}

/** The database refused the correction (guard_transaction_correction). */
export class CorrectionRefusedError extends Error {
  constructor() {
    super("The correction was refused.");
    this.name = "CorrectionRefusedError";
  }
}

const COLUMNS =
  "id, account_id, bucket_id, transaction_type, status, amount_cents, occurred_at, description, raw_description, is_excluded_from_spending, transfer_pair_id, source";

function nextMonth(month: string): string {
  const [year, mon] = month.split("-").map(Number) as [number, number];
  return mon === 12
    ? `${year + 1}-01`
    : `${year}-${String(mon + 1).padStart(2, "0")}`;
}

/** Imported rows are stored at noon UTC on the bank's date; take the date part. */
function dateOf(occurredAt: string): string {
  return occurredAt.slice(0, 10);
}

export class SupabaseTransactionsRepository implements TransactionsRepository {
  constructor(private readonly client: AppSupabaseClient) {}

  async getLedgerSpan(
    userId: string,
  ): Promise<{ first: string; last: string } | null> {
    const edge = async (ascending: boolean) => {
      const { data, error } = await this.client
        .from("transactions")
        .select("occurred_at")
        .eq("user_id", userId)
        .order("occurred_at", { ascending })
        .limit(1);
      if (error) throw new Error("Failed to load transactions.");
      return data?.[0]?.occurred_at ?? null;
    };
    const [first, last] = await Promise.all([edge(true), edge(false)]);
    return first && last ? { first: dateOf(first), last: dateOf(last) } : null;
  }

  async listForCorrection(
    userId: string,
    ids: readonly string[],
  ): Promise<CorrectionTarget[]> {
    const { data, error } = await this.client
      .from("transactions")
      .select(
        "id, account_id, bucket_id, transaction_type, status, transfer_pair_id, raw_description",
      )
      .eq("user_id", userId)
      .in("id", [...ids]);
    if (error) throw new Error("Failed to load transactions.");
    return (data ?? []).map((row) => ({
      id: row.id,
      accountId: row.account_id,
      bucketId: row.bucket_id,
      transactionType: row.transaction_type,
      status: row.status,
      transferPairId: row.transfer_pair_id,
      rawDescription: row.raw_description,
    }));
  }

  async listPending(userId: string): Promise<PendingCashMovementRecord[]> {
    const { data, error } = await this.client
      .from("transactions")
      .select("account_id, transaction_type, amount_cents")
      .eq("user_id", userId)
      .eq("status", "pending");

    if (error) {
      throw new Error("Failed to load transactions.");
    }

    return (data ?? []).map((row) => ({
      accountId: row.account_id,
      transactionType: row.transaction_type,
      amountCents: BigInt(row.amount_cents),
    }));
  }

  async correctTransactions(
    ids: readonly string[],
    changes: Json,
    rule: Json | null,
  ): Promise<number> {
    const { data, error } = await this.client.rpc("correct_transactions", {
      p_ids: [...ids],
      p_changes: changes,
      p_rule: rule,
    });
    if (error?.code === "P0002") throw new TransactionNotFoundError();
    if (error?.code === "23514") throw new CorrectionRefusedError();
    if (error || typeof data !== "number") {
      throw new Error("Failed to correct transactions.");
    }
    return data;
  }

  async listLedgerMonth(
    userId: string,
    query: LedgerQuery,
  ): Promise<LedgerRecord[]> {
    let request = this.client
      .from("transactions")
      .select(COLUMNS)
      .eq("user_id", userId)
      .gte("occurred_at", `${query.month}-01T00:00:00.000Z`)
      .lt("occurred_at", `${nextMonth(query.month)}-01T00:00:00.000Z`);

    if (query.accountId) request = request.eq("account_id", query.accountId);
    if (query.bucket === "none") request = request.is("bucket_id", null);
    else if (query.bucket) request = request.eq("bucket_id", query.bucket);
    if (query.show === "review") {
      request = request.eq("status", "pending_categorization");
    } else if (query.show !== "all") {
      request = request.in("transaction_type", [
        ...LEDGER_GROUP_TYPES[query.show],
      ]);
    }

    const { data, error } = await request
      .order("occurred_at", { ascending: false })
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .limit(LEDGER_MONTH_LIMIT + 1);

    if (error) {
      throw new Error("Failed to load transactions.");
    }
    return (data ?? []).map((row) => ({
      id: row.id,
      accountId: row.account_id,
      bucketId: row.bucket_id,
      transactionType: row.transaction_type,
      status: row.status,
      amountCents: BigInt(row.amount_cents),
      occurredOn: dateOf(row.occurred_at),
      description: row.description,
      rawDescription: row.raw_description,
      isExcludedFromSpending: row.is_excluded_from_spending,
      transferPairId: row.transfer_pair_id,
      source: row.source,
    }));
  }
}
