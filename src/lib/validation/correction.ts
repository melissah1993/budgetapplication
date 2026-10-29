import { boundedArray, z } from "@/lib/validation/zod";
import { TRANSACTION_TYPES } from "./import";

/** Most rows one correction may change (the RPC's own limit). */
export const CORRECTION_MAX_ROWS = 500;

/**
 * A correction from the ledger. Each field is optional: absent means
 * "leave it". `bucketId: null` takes the rows out of any bucket.
 */
export const correctionSchema = z
  .object({
    ids: boundedArray(z.string().uuid(), { min: 1, max: CORRECTION_MAX_ROWS }),
    bucketId: z.string().uuid().nullable().optional(),
    transactionType: z.enum(TRANSACTION_TYPES).optional(),
    /** True marks the rows reviewed; false puts them back for review. */
    reviewed: z.boolean().optional(),
    /** False keeps the rows out of spending totals. */
    countsTowardSpending: z.boolean().optional(),
    /** Remember the merchant → bucket for future imports. */
    remember: z.boolean().optional(),
  })
  .refine(
    (c) =>
      c.bucketId !== undefined ||
      c.transactionType !== undefined ||
      c.reviewed !== undefined ||
      c.countsTowardSpending !== undefined,
    { message: "Nothing to change." },
  )
  .refine((c) => c.transactionType === undefined || c.ids.length === 1, {
    message: "Change the type of one transaction at a time.",
  })
  .refine((c) => !c.remember || typeof c.bucketId === "string", {
    message: "Choose a bucket to remember.",
  });

export type CorrectionInput = z.infer<typeof correctionSchema>;
