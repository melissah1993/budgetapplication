import { z } from "@/lib/validation/zod";

/** $1,000,000.00. Matches the largest bill amount. */
export const CASH_BUFFER_MAX_CENTS = 100_000_000n;

const TOO_LARGE = "That amount is larger than Mission Control supports.";

/**
 * The cash buffer arrives as integer cents in a string, so it never passes
 * through a floating-point number.
 */
export const cashBufferSchema = z
  .string()
  .trim()
  .regex(/^\d+$/, "Enter an amount, such as 250 or 250.00.")
  .transform((value) => BigInt(value))
  .refine((cents) => cents <= CASH_BUFFER_MAX_CENTS, TOO_LARGE);
