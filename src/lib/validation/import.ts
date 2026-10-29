import { boundedArray, z } from "@/lib/validation/zod";
import { CATEGORY_KEYS } from "@/domain/categorization/categories";
import { DEDUP_HASH_PATTERN } from "@/domain/ingestion/dedup";
import { isoDateSchema } from "./finance";

/** Most rows one import may check or commit (statement-onboarding.md §4). */
export const IMPORT_MAX_ROWS = 10_000;

/**
 * Before approval the browser asks which of its rows the ledger already
 * holds. It sends dedup hashes only, never row content
 * (privacy-architecture.md §3 step 5).
 */
export const existingHashesSchema = z.object({
  accountId: z.string().uuid(),
  hashes: boundedArray(
    z.string().regex(DEDUP_HASH_PATTERN, "must be a dedup hash"),
    { max: IMPORT_MAX_ROWS },
  ),
});

export type ExistingHashesInput = z.input<typeof existingHashesSchema>;

const MOVEMENTS = [
  "spending",
  "obligation",
  "income",
  "transfer",
  "card_payment",
  "refund",
  "reimbursement",
  "needs_review",
] as const;

export const TRANSACTION_TYPES = [
  "purchase",
  "income",
  "transfer_in",
  "transfer_out",
  "credit_card_payment",
  "debt_payment",
  "refund",
  "fee",
  "interest",
  "reimbursement",
  "cash_withdrawal",
  "other",
] as const;

/**
 * One approved row as the browser sends it at commit: normalized fields
 * only, never the file or its unmapped columns (privacy-architecture.md §3).
 * The server recomputes `dedupHash` from these fields and `ordinal`.
 */
export const importRowSchema = z.object({
  key: z.string().min(1).max(200),
  accountId: z.string().uuid(),
  occurredOn: isoDateSchema,
  /** Positive integer cents as digits; JSON has no bigint. */
  amountCents: z.string().regex(/^[1-9]\d{0,14}$/, "must be whole cents"),
  direction: z.enum(["inflow", "outflow"]),
  rawDescription: z.string().trim().min(1).max(500),
  transactionType: z.enum(TRANSACTION_TYPES),
  movement: z.enum(MOVEMENTS),
  pairKey: z.string().min(1).max(200).nullable(),
  categoryKey: z.enum(CATEGORY_KEYS).nullable(),
  /**
   * An existing bucket a saved rule assigned the row to (imports after
   * onboarding). The server accepts only the user's active buckets.
   */
  bucketId: z.string().uuid().nullable().optional(),
  ordinal: z.number().int().min(0).max(IMPORT_MAX_ROWS),
  dedupHash: z.string().regex(DEDUP_HASH_PATTERN, "must be a dedup hash"),
});

export const importBatchSchema = z.object({
  coverage: boundedArray(
    z.object({
      accountId: z.string().uuid(),
      start: isoDateSchema,
      end: isoDateSchema,
    }),
    { min: 1, max: 50 },
  ),
  transactions: boundedArray(importRowSchema, { max: IMPORT_MAX_ROWS }),
  /** Corrections to remember, by merchant key and category. */
  remember: boundedArray(
    z.object({
      matchPattern: z.string().trim().min(3).max(200),
      categoryKey: z.enum(CATEGORY_KEYS),
    }),
    { max: 500 },
  ),
});

export type ImportRowInput = z.infer<typeof importRowSchema>;
export type ImportBatchInput = z.infer<typeof importBatchSchema>;
