/**
 * Normalize and dedup (ONB-4; statement-onboarding.md §2, §10).
 *
 * Every committed row carries a dedup hash, and the ledger is unique on
 * `(user_id, account_id, dedup_hash)` among rows that are not void (ONB-1).
 * The hash covers the account, the bank's date, the direction, the amount,
 * the normalized description, and an **occurrence ordinal**: the n-th
 * identical row within one statement. So two real $4.50 coffees on one day
 * stay two rows (ordinals 0 and 1), while importing the same statement again,
 * or an overlapping one, adds nothing.
 *
 * Ordinals are counted per statement, never across a batch. Two overlapping
 * statements of one account both number their shared rows from 0, so the
 * overlap produces equal hashes and is kept once.
 *
 * The same function runs in the browser (preview) and on the server (the
 * re-check at commit): SHA-256 through `crypto.subtle`, which both provide.
 * The hash is stored, so its input format is versioned and must never change
 * in place; a new format needs a new version and a migration plan.
 */
import type { IngestedTransaction } from "./types";

/** Prefix of the hashed input. Changing the format means a new version. */
export const DEDUP_HASH_VERSION = "mc-dedup-v1";

/** Lowercase hex SHA-256: what `dedup_hash` holds. */
export const DEDUP_HASH_PATTERN = /^[0-9a-f]{64}$/;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The description as it is compared for duplicates: Unicode NFC, runs of
 * whitespace collapsed to one space, trimmed, and lowercased. Nothing else —
 * merchant normalization (ONB-6) may change over time, and a stored hash
 * must not.
 */
export function normalizeDescriptionForDedup(raw: string): string {
  return raw.normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase();
}

/** The fields two rows must share to be the same transaction. */
function identityFields(transaction: IngestedTransaction): string[] {
  if (transaction.amountCents <= 0n) {
    throw new RangeError("A transaction amount must be greater than zero.");
  }
  if (!ISO_DATE.test(transaction.occurredOn)) {
    throw new RangeError("A transaction date must be YYYY-MM-DD.");
  }
  return [
    transaction.accountId.toLowerCase(),
    transaction.occurredOn,
    transaction.direction,
    transaction.amountCents.toString(),
    normalizeDescriptionForDedup(transaction.rawDescription),
  ];
}

/**
 * The exact text that is hashed: a JSON array, so no description can be
 * crafted to collide with another row's fields.
 */
export function dedupHashInput(
  transaction: IngestedTransaction,
  ordinal: number,
): string {
  if (!Number.isInteger(ordinal) || ordinal < 0) {
    throw new RangeError("An occurrence ordinal is a whole number from 0.");
  }
  return JSON.stringify([
    DEDUP_HASH_VERSION,
    ...identityFields(transaction),
    ordinal,
  ]);
}

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

/** SHA-256 of `dedupHashInput`, as lowercase hex. */
export async function computeDedupHash(
  transaction: IngestedTransaction,
  ordinal: number,
): Promise<string> {
  const bytes = new TextEncoder().encode(dedupHashInput(transaction, ordinal));
  return toHex(await globalThis.crypto.subtle.digest("SHA-256", bytes));
}

/** Where a row came from in the input: statement index, then row index. */
export interface RowPosition {
  statement: number;
  row: number;
}

export interface HashedTransaction extends RowPosition {
  transaction: IngestedTransaction;
  /** Which identical copy this is within its statement, from 0. */
  ordinal: number;
  dedupHash: string;
}

export interface PendingTransaction extends RowPosition {
  transaction: IngestedTransaction;
}

export interface PreparedImportBatch {
  /**
   * One row per `(accountId, dedupHash)`, in input order; where statements
   * overlap, the earlier statement's row is kept.
   */
  rows: HashedTransaction[];
  /** Rows a previous statement in this batch already holds. */
  overlapping: HashedTransaction[];
  /**
   * Marked pending by the statement. They may post later with another
   * amount, so they are not hashed, not counted for ordinals, and not
   * committed (statement-onboarding.md §8).
   */
  pending: PendingTransaction[];
}

/**
 * Hashes every posted row of every statement and drops the copies that
 * overlapping statements share. Each inner array is one statement, in file
 * order. Deterministic: the same statements give the same result.
 */
export async function prepareImportBatch(
  statements: readonly (readonly IngestedTransaction[])[],
): Promise<PreparedImportBatch> {
  const pending: PendingTransaction[] = [];
  const toHash: Array<Omit<HashedTransaction, "dedupHash">> = [];

  statements.forEach((transactions, statement) => {
    const seen = new Map<string, number>();
    transactions.forEach((transaction, row) => {
      if (transaction.pending) {
        pending.push({ statement, row, transaction });
        return;
      }
      const identity = JSON.stringify(identityFields(transaction));
      const ordinal = seen.get(identity) ?? 0;
      seen.set(identity, ordinal + 1);
      toHash.push({ statement, row, transaction, ordinal });
    });
  });

  const hashed = await Promise.all(
    toHash.map(async (item) => ({
      ...item,
      dedupHash: await computeDedupHash(item.transaction, item.ordinal),
    })),
  );

  const rows: HashedTransaction[] = [];
  const overlapping: HashedTransaction[] = [];
  const kept = new Set<string>();
  for (const item of hashed) {
    const key = `${item.transaction.accountId.toLowerCase()} ${item.dedupHash}`;
    if (kept.has(key)) {
      overlapping.push(item);
    } else {
      kept.add(key);
      rows.push(item);
    }
  }

  return { rows, overlapping, pending };
}

/** The hashes to check against the ledger, grouped by account. */
export function dedupHashesByAccount(
  rows: readonly HashedTransaction[],
): Map<string, string[]> {
  const byAccount = new Map<string, string[]>();
  for (const { transaction, dedupHash } of rows) {
    const accountId = transaction.accountId.toLowerCase();
    const hashes = byAccount.get(accountId) ?? [];
    hashes.push(dedupHash);
    byAccount.set(accountId, hashes);
  }
  return byAccount;
}

export interface LedgerDedupResult {
  /** Rows not yet in the ledger: what a commit would add. */
  newRows: HashedTransaction[];
  /** Rows the ledger already holds; skipped, never an error. */
  alreadyImported: HashedTransaction[];
}

/**
 * Splits prepared rows by whether the ledger already has them.
 * `existing` maps a lowercase account id (as `dedupHashesByAccount` gives
 * it) to the hashes found for it.
 */
export function excludeAlreadyImported(
  rows: readonly HashedTransaction[],
  existing: ReadonlyMap<string, ReadonlySet<string>>,
): LedgerDedupResult {
  const newRows: HashedTransaction[] = [];
  const alreadyImported: HashedTransaction[] = [];
  for (const item of rows) {
    const found = existing.get(item.transaction.accountId.toLowerCase());
    if (found?.has(item.dedupHash)) {
      alreadyImported.push(item);
    } else {
      newRows.push(item);
    }
  }
  return { newRows, alreadyImported };
}
