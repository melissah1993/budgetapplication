"use server";

import { revalidatePath } from "next/cache";
import { z } from "@/lib/validation/zod";
import { getUser } from "@/lib/supabase/get-user";
import {
  TOO_MANY_CHANGES,
  withinRateLimit,
} from "@/server/security/rate-limit";
import { createClient } from "@/lib/supabase/server";
import {
  bucketFormFieldErrors,
  bucketFormSchema,
  type BucketFormField,
  type BucketFormInput,
} from "@/lib/validation/budget-bucket";
import { BucketNotFoundError } from "@/server/repositories/budgets-repository";
import {
  BucketGoalFundingError,
  BucketNameConflictError,
  BudgetsService,
} from "@/server/services/budgets-service";
import { resolveUserToday } from "@/server/services/user-today";
import type { AppSupabaseClient } from "@/server/supabase-client";

export type BucketActionResult =
  | { ok: true }
  | {
      ok: false;
      error: string;
      fieldErrors?: Partial<Record<BucketFormField, string>>;
    };

const NOT_SIGNED_IN: BucketActionResult = {
  ok: false,
  error: "You must be signed in to change your buckets.",
};

const bucketIdSchema = z.string().uuid();

/** The plan appears on both screens, so both are refreshed after a change. */
function revalidatePlan() {
  revalidatePath("/budgets");
  revalidatePath("/dashboard");
}

/** Turns a failed bucket write into something safe and useful to show. */
function failure(error: unknown, fallback: string): BucketActionResult {
  if (error instanceof BucketNameConflictError) {
    return {
      ok: false,
      error: error.message,
      fieldErrors: { name: error.message },
    };
  }
  if (error instanceof BucketGoalFundingError) {
    return {
      ok: false,
      error: error.message,
      fieldErrors: { bucketType: error.message },
    };
  }
  if (error instanceof BucketNotFoundError) {
    return {
      ok: false,
      error: "That bucket no longer exists. Refresh the page and try again.",
    };
  }
  return { ok: false, error: fallback };
}

/**
 * Creates a bucket or edits one. The monthly amount applies to the current
 * month and every later one. Authenticate, validate, delegate.
 */
export async function saveBucketAction(
  input: BucketFormInput,
): Promise<BucketActionResult> {
  const user = await getUser();
  if (!user) return NOT_SIGNED_IN;
  if (!(await withinRateLimit("write"))) return TOO_MANY_CHANGES;

  const parsed = bucketFormSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: "Check the highlighted fields.",
      fieldErrors: bucketFormFieldErrors(parsed.error),
    };
  }

  const supabase = (await createClient()) as unknown as AppSupabaseClient;
  try {
    const asOfDate = await resolveUserToday(supabase, user.id, new Date());
    await BudgetsService.withSupabaseClient(supabase).saveBucket(
      user.id,
      parsed.data,
      asOfDate,
    );
  } catch (error) {
    return failure(
      error,
      "Could not save the bucket. Nothing was changed — please try again.",
    );
  }

  revalidatePlan();
  return { ok: true };
}

/** Archives a bucket. Any goal it funded stays active with no funding source. */
export async function archiveBucketAction(
  bucketId: string,
): Promise<BucketActionResult> {
  const user = await getUser();
  if (!user) return NOT_SIGNED_IN;
  if (!(await withinRateLimit("write"))) return TOO_MANY_CHANGES;

  const parsed = bucketIdSchema.safeParse(bucketId);
  if (!parsed.success) {
    return failure(new BucketNotFoundError(), "");
  }

  const supabase = (await createClient()) as unknown as AppSupabaseClient;
  try {
    await BudgetsService.withSupabaseClient(supabase).archiveBucket(
      user.id,
      parsed.data,
    );
  } catch (error) {
    return failure(
      error,
      "Could not archive the bucket. Nothing was changed — please try again.",
    );
  }

  revalidatePlan();
  return { ok: true };
}

/** Restores an archived bucket. Its earlier goal link is not restored. */
export async function restoreBucketAction(
  bucketId: string,
): Promise<BucketActionResult> {
  const user = await getUser();
  if (!user) return NOT_SIGNED_IN;
  if (!(await withinRateLimit("write"))) return TOO_MANY_CHANGES;

  const parsed = bucketIdSchema.safeParse(bucketId);
  if (!parsed.success) {
    return failure(new BucketNotFoundError(), "");
  }

  const supabase = (await createClient()) as unknown as AppSupabaseClient;
  try {
    await BudgetsService.withSupabaseClient(supabase).restoreBucket(
      user.id,
      parsed.data,
    );
  } catch (error) {
    return failure(
      error,
      "Could not restore the bucket. Nothing was changed — please try again.",
    );
  }

  revalidatePlan();
  return { ok: true };
}
