import { z } from "@/lib/validation/zod";
import { DEDUP_HASH_PATTERN } from "@/domain/ingestion/dedup";

/** Most rows one import may check or commit (statement-onboarding.md §4). */
export const IMPORT_MAX_ROWS = 10_000;

/**
 * Before approval the browser asks which of its rows the ledger already
 * holds. It sends dedup hashes only, never row content
 * (privacy-architecture.md §3 step 5).
 */
export const existingHashesSchema = z.object({
  accountId: z.string().uuid(),
  hashes: z
    .array(z.string().regex(DEDUP_HASH_PATTERN, "must be a dedup hash"))
    .max(IMPORT_MAX_ROWS),
});

export type ExistingHashesInput = z.input<typeof existingHashesSchema>;
