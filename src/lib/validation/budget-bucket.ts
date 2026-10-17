import { z } from "@/lib/validation/zod";
import { parseDollarsToCents } from "@/lib/money/parse";

/**
 * Boundary schema for the Budgets tab's create/edit form. The amount arrives
 * as the text the user typed and leaves as integer cents; nothing is coerced.
 */

export const BUCKET_NAME_MAX_LENGTH = 120;
/** $100,000,000.00 per bucket — the same ceiling first-run setup applies. */
export const BUCKET_MAX_MONTHLY_CENTS = 10_000_000_000n;

export const bucketFormSchema = z.object({
  /** Null creates a bucket; an id edits that bucket. */
  id: z.string().uuid().nullable(),
  name: z
    .string()
    .trim()
    .min(1, "Enter a name.")
    .max(
      BUCKET_NAME_MAX_LENGTH,
      `Use ${BUCKET_NAME_MAX_LENGTH} characters or fewer.`,
    ),
  bucketType: z.enum(["essential", "discretionary", "debt", "savings", "goal"]),
  monthlyTarget: z.string().transform((value, ctx) => {
    const cents = parseDollarsToCents(value);
    if (cents === null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Enter an amount such as 650 or 650.50.",
      });
      return z.NEVER;
    }
    if (cents > BUCKET_MAX_MONTHLY_CENTS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "That amount is larger than Mission Control supports.",
      });
      return z.NEVER;
    }
    return cents;
  }),
  capType: z.enum(["none", "soft", "hard"]),
});

/** What the form sends: the amount is still text. */
export type BucketFormInput = z.input<typeof bucketFormSchema>;
/** What the service receives: the amount is integer cents. */
export type ValidatedBucketForm = z.output<typeof bucketFormSchema>;

export type BucketFormField =
  "name" | "bucketType" | "monthlyTarget" | "capType";

const FALLBACK_MESSAGES: Partial<Record<BucketFormField, string>> = {
  bucketType: "Choose a bucket type.",
  capType: "Choose a limit.",
};

/** The first message per field, ready to show beside that field. */
export function bucketFormFieldErrors(
  error: z.ZodError,
): Partial<Record<BucketFormField, string>> {
  const errors: Partial<Record<BucketFormField, string>> = {};
  for (const issue of error.issues) {
    const field = issue.path[0];
    if (
      field !== "name" &&
      field !== "bucketType" &&
      field !== "monthlyTarget" &&
      field !== "capType"
    ) {
      continue;
    }
    if (errors[field]) continue;
    errors[field] =
      issue.code === z.ZodIssueCode.custom || field === "name"
        ? issue.message
        : (FALLBACK_MESSAGES[field] ?? issue.message);
  }
  return errors;
}
