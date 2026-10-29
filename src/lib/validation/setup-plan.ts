import { boundedArray, z } from "@/lib/validation/zod";
import { CATEGORY_KEYS } from "@/domain/categorization/categories";
import { isoDateSchema } from "./finance";

/**
 * Boundary schema for the first-run setup payload (F11). A server action is a
 * public HTTP endpoint, so the wizard's own constraints are not enforcement.
 *
 * Nothing here coerces: a malformed amount is an error, never a silent $0.
 */

export const SETUP_MAX_BUCKETS = 60;
export const SETUP_MAX_GOALS = 40;
export const SETUP_MAX_NAME_LENGTH = 120;
/** Per-amount ceiling in whole dollars; far below the safe-integer cents range. */
export const SETUP_MAX_DOLLARS = 100_000_000;

function hasAtMostTwoDecimals(value: number): boolean {
  return Math.abs(value * 100 - Math.round(value * 100)) < 1e-6;
}

function isRealCalendarDate(isoDate: string): boolean {
  const parsed = new Date(`${isoDate}T00:00:00.000Z`);
  return (
    !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === isoDate
  );
}

const dollarsSchema = z
  .number({ invalid_type_error: "must be a number" })
  .finite("must be a number")
  .nonnegative("must be zero or more")
  .max(SETUP_MAX_DOLLARS, "is larger than Mission Control supports")
  .refine(hasAtMostTwoDecimals, "can have at most two decimal places");

const nameSchema = z
  .string()
  .trim()
  .min(1, "is required")
  .max(
    SETUP_MAX_NAME_LENGTH,
    `must be ${SETUP_MAX_NAME_LENGTH} characters or fewer`,
  );

const clientIdSchema = z.string().min(1).max(100);

export const setupBucketSchema = z.object({
  id: clientIdSchema,
  name: nameSchema,
  monthlyTarget: dollarsSchema,
  type: z.enum(["essential", "discretionary", "savings", "debt"]),
  limitMode: z.enum(["none", "soft", "hard"]),
  /**
   * Statement-first onboarding only: the suggestion categories this bucket
   * covers, so imported rows land in it. A category belongs to one bucket.
   */
  categoryKeys: boundedArray(z.enum(CATEGORY_KEYS), {
    max: CATEGORY_KEYS.length,
  }).optional(),
});

export const setupGoalSchema = z.object({
  id: clientIdSchema,
  name: nameSchema,
  type: z.enum([
    "emergency_fund",
    "debt_payoff",
    "savings",
    "future_purchase",
    "travel",
    "home_project",
    "retirement",
    "custom",
  ]),
  targetAmount: dollarsSchema,
  currentAmount: dollarsSchema,
  /** Empty string means "no target date" in the wizard. */
  targetDate: z.union([
    z.literal(""),
    isoDateSchema.refine(isRealCalendarDate, "is not a real calendar date"),
  ]),
  priority: z.enum(["high", "medium", "low"]),
  fundingBucketId: clientIdSchema.nullable(),
});

export const setupPlanSchema = z
  .object({
    buckets: boundedArray(setupBucketSchema, {
      max: SETUP_MAX_BUCKETS,
      maxMessage: `can have at most ${SETUP_MAX_BUCKETS} entries`,
    }),
    goals: boundedArray(setupGoalSchema, {
      max: SETUP_MAX_GOALS,
      maxMessage: `can have at most ${SETUP_MAX_GOALS} entries`,
    }),
  })
  .superRefine((plan, ctx) => {
    const bucketIds = new Set<string>();
    const bucketNames = new Set<string>();
    plan.buckets.forEach((bucket, index) => {
      if (bucketIds.has(bucket.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["buckets", index, "id"],
          message: "is duplicated",
        });
      }
      bucketIds.add(bucket.id);

      // Mirrors budget_buckets_user_name_active_key, which is case-sensitive.
      if (bucketNames.has(bucket.name)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["buckets", index, "name"],
          message: "is already used by another bucket",
        });
      }
      bucketNames.add(bucket.name);
    });

    const claimedCategories = new Set<string>();
    plan.buckets.forEach((bucket, index) => {
      for (const category of bucket.categoryKeys ?? []) {
        if (claimedCategories.has(category)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["buckets", index, "categoryKeys"],
            message: "includes a category another bucket already covers",
          });
        }
        claimedCategories.add(category);
      }
    });

    const goalIds = new Set<string>();
    const claimedBucketIds = new Set<string>();
    plan.goals.forEach((goal, index) => {
      if (goalIds.has(goal.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["goals", index, "id"],
          message: "is duplicated",
        });
      }
      goalIds.add(goal.id);

      if (goal.fundingBucketId === null) return;
      if (!bucketIds.has(goal.fundingBucketId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["goals", index, "fundingBucketId"],
          message: "refers to a bucket that is not in this plan",
        });
        return;
      }
      // rules.md Savings and goals #10: a bucket funds at most one goal.
      if (claimedBucketIds.has(goal.fundingBucketId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["goals", index, "fundingBucketId"],
          message: "is a bucket that already funds another goal",
        });
      }
      claimedBucketIds.add(goal.fundingBucketId);
    });
  });

export type ValidatedSetupPlan = z.infer<typeof setupPlanSchema>;

const FIELD_LABELS: Record<string, string> = {
  name: "name",
  monthlyTarget: "monthly target",
  type: "type",
  limitMode: "limit",
  categoryKeys: "categories",
  targetAmount: "target amount",
  currentAmount: "current amount",
  targetDate: "target date",
  priority: "priority",
  fundingBucketId: "funding bucket",
  id: "id",
};

export interface SetupFieldError {
  /** Dotted path into the payload, e.g. `buckets.2.monthlyTarget`. */
  path: string;
  message: string;
}

/** The entry's own name when it has a usable one, so the user can find it. */
function entryName(input: unknown, collection: string, index: number) {
  if (typeof input !== "object" || input === null) return null;
  const entries = (input as Record<string, unknown>)[collection];
  if (!Array.isArray(entries)) return null;
  const entry: unknown = entries[index];
  if (typeof entry !== "object" || entry === null) return null;
  const name = (entry as Record<string, unknown>).name;
  if (typeof name !== "string") return null;
  const trimmed = name.trim();
  return trimmed.length > 0 && trimmed.length <= SETUP_MAX_NAME_LENGTH
    ? trimmed
    : null;
}

/** Turns one Zod issue into a sentence the wizard can show as-is. */
function describeIssue(issue: z.ZodIssue, input: unknown): string {
  const [collection, index, field] = issue.path;
  if (
    (collection === "buckets" || collection === "goals") &&
    typeof index === "number"
  ) {
    const noun = collection === "buckets" ? "Bucket" : "Goal";
    const name = entryName(input, collection, index);
    const subject = name ? `${noun} “${name}”` : `${noun} ${index + 1}`;
    const label =
      typeof field === "string" ? (FIELD_LABELS[field] ?? field) : "entry";
    return `${subject}: ${label} ${issue.message}.`;
  }
  if (collection === "buckets" || collection === "goals") {
    const noun = collection === "buckets" ? "Buckets" : "Goals";
    return `${noun}: the list ${issue.message}.`;
  }
  return "Your plan could not be read. Reload the page and try again.";
}

/** `input` is the raw payload, used only to name the offending entry. */
export function setupFieldErrors(
  error: z.ZodError,
  input: unknown,
): SetupFieldError[] {
  return error.issues.map((issue) => ({
    path: issue.path.join("."),
    message: describeIssue(issue, input),
  }));
}
