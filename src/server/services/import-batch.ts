/**
 * Builds the payload `commit_import_batch` writes, from rows the browser
 * approved (ONB-9; statement-onboarding.md §2–§4). The browser is not
 * trusted: every row is re-checked here before anything is written.
 *
 * - The account must be one of the user's open accounts.
 * - The dedup hash is recomputed from the row's fields and ordinal and must
 *   match; a mismatch means the row was altered, so the batch is refused.
 * - A transaction type must fit the direction money moved.
 * - A pair (transfer, card or loan payment) must be symmetric, between two
 *   different accounts, of equal amount, in opposite directions.
 * - Categories become bucket ids only through the plan's own buckets.
 *
 * Errors carry a reason code and the row's position, never its values.
 */
import type { CategoryKey } from "@/domain/categorization/categories";
import { normalizeMerchant } from "@/domain/categorization/normalize-merchant";
import { computeDedupHash } from "@/domain/ingestion/dedup";
import { toDbCents } from "@/lib/money/serialize";
import type { ImportBatchInput, ImportRowInput } from "@/lib/validation/import";
import type { TransactionType } from "@/types/finance";
import type { Json } from "@/types/database";

export type ImportBatchError =
  | { reason: "unknown_account"; row: number }
  | { reason: "hash_mismatch"; row: number }
  | { reason: "type_direction_mismatch"; row: number }
  | { reason: "duplicate_key"; row: number }
  | { reason: "invalid_pair"; row: number }
  | { reason: "unknown_bucket"; row: number }
  | { reason: "coverage_account_unknown" };

export type BuiltImportBatch =
  | { ok: true; payload: Json; rowCount: number }
  | { ok: false; error: ImportBatchError };

const OUTFLOW_TYPES = new Set<TransactionType>([
  "purchase",
  "fee",
  "interest",
  "transfer_out",
  "credit_card_payment",
  "debt_payment",
  "cash_withdrawal",
  "other",
]);
const INFLOW_TYPES = new Set<TransactionType>([
  "income",
  "transfer_in",
  "refund",
  "reimbursement",
  "interest",
  "credit_card_payment",
  "debt_payment",
  "other",
]);
/** Movements whose pair is the other side of the same money. */
const PAIRED_MOVEMENTS = new Set(["transfer", "card_payment", "obligation"]);
/** Movements that land in a bucket. */
const CATEGORIZABLE = new Set([
  "spending",
  "refund",
  "obligation",
  "reimbursement",
]);

export interface BuildImportBatchContext {
  /** The user's open account ids. */
  accountIds: ReadonlySet<string>;
  /** Category → the database id of the plan bucket that covers it. */
  bucketIdByCategory: ReadonlyMap<CategoryKey, string>;
  /** The user's active bucket ids, for rows a saved rule assigned. */
  bucketIds?: ReadonlySet<string>;
  label: string;
  purpose: "onboarding" | "import";
  newId?: () => string;
}

export async function buildImportBatch(
  input: ImportBatchInput,
  context: BuildImportBatchContext,
): Promise<BuiltImportBatch> {
  const newId = context.newId ?? (() => crypto.randomUUID());
  const accounts = new Set(
    [...context.accountIds].map((id) => id.toLowerCase()),
  );
  const rows = input.transactions;
  const bucketIds = new Set(
    [...(context.bucketIds ?? [])].map((id) => id.toLowerCase()),
  );

  for (const coverage of input.coverage) {
    if (!accounts.has(coverage.accountId.toLowerCase())) {
      return { ok: false, error: { reason: "coverage_account_unknown" } };
    }
  }

  const byKey = new Map<string, { row: ImportRowInput; index: number }>();
  for (const [index, row] of rows.entries()) {
    if (byKey.has(row.key))
      return { ok: false, error: { reason: "duplicate_key", row: index } };
    byKey.set(row.key, { row, index });
  }

  for (const [index, row] of rows.entries()) {
    if (!accounts.has(row.accountId.toLowerCase())) {
      return { ok: false, error: { reason: "unknown_account", row: index } };
    }
    const allowed = row.direction === "outflow" ? OUTFLOW_TYPES : INFLOW_TYPES;
    if (!allowed.has(row.transactionType)) {
      return {
        ok: false,
        error: { reason: "type_direction_mismatch", row: index },
      };
    }
    const hash = await computeDedupHash(
      {
        accountId: row.accountId,
        source: "csv",
        externalId: null,
        occurredOn: row.occurredOn,
        amountCents: BigInt(row.amountCents),
        direction: row.direction,
        rawDescription: row.rawDescription,
        pending: false,
      },
      row.ordinal,
    );
    if (hash !== row.dedupHash)
      return { ok: false, error: { reason: "hash_mismatch", row: index } };

    if (row.bucketId && !bucketIds.has(row.bucketId.toLowerCase())) {
      return { ok: false, error: { reason: "unknown_bucket", row: index } };
    }

    if (row.pairKey !== null && PAIRED_MOVEMENTS.has(row.movement)) {
      const partner = byKey.get(row.pairKey)?.row;
      if (
        !partner ||
        partner.pairKey !== row.key ||
        partner.accountId.toLowerCase() === row.accountId.toLowerCase() ||
        partner.amountCents !== row.amountCents ||
        partner.direction === row.direction
      ) {
        return { ok: false, error: { reason: "invalid_pair", row: index } };
      }
    }
  }

  const ids = new Map(rows.map((row) => [row.key, newId()]));
  const transactions = rows.map((row) => {
    const bucketId = !CATEGORIZABLE.has(row.movement)
      ? null
      : row.bucketId
        ? row.bucketId
        : row.categoryKey
          ? (context.bucketIdByCategory.get(row.categoryKey) ?? null)
          : null;
    const merchant = normalizeMerchant(row.rawDescription).display;
    return {
      id: ids.get(row.key)!,
      account_id: row.accountId,
      transaction_type: row.transactionType,
      // A row the user has not settled stays visible for review in the ledger.
      status:
        row.movement === "needs_review" ? "pending_categorization" : "settled",
      amount_cents: toDbCents(BigInt(row.amountCents)),
      occurred_on: row.occurredOn,
      description: merchant === "" ? row.rawDescription : merchant,
      raw_description: row.rawDescription,
      dedup_hash: row.dedupHash,
      bucket_id: bucketId,
      pair_id:
        row.pairKey !== null && PAIRED_MOVEMENTS.has(row.movement)
          ? ids.get(row.pairKey)!
          : null,
    };
  });

  const rowsByAccount = new Map<string, number>();
  for (const row of rows) {
    rowsByAccount.set(
      row.accountId,
      (rowsByAccount.get(row.accountId) ?? 0) + 1,
    );
  }

  const rules = input.remember.flatMap((rule) => {
    const bucketId = context.bucketIdByCategory.get(rule.categoryKey);
    return bucketId
      ? [{ match_pattern: rule.matchPattern, bucket_id: bucketId }]
      : [];
  });

  return {
    ok: true,
    rowCount: rows.length,
    payload: {
      label: context.label,
      purpose: context.purpose,
      coverage: input.coverage.map((c) => ({
        accountId: c.accountId,
        start: c.start,
        end: c.end,
        rows: rowsByAccount.get(c.accountId) ?? 0,
      })),
      transactions,
      rules,
    },
  };
}
