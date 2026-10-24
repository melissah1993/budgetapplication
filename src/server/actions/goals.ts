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
  goalFormFieldErrors,
  goalFormSchema,
  type GoalFormField,
  type GoalFormInput,
} from "@/lib/validation/goal";
import { GoalNotFoundError } from "@/server/repositories/goals-repository";
import { BucketGoalFundingError } from "@/server/services/budgets-service";
import { GoalRuleError, GoalsService } from "@/server/services/goals-service";
import type { AppSupabaseClient } from "@/server/supabase-client";

export type GoalActionResult =
  | { ok: true }
  | {
      ok: false;
      error: string;
      fieldErrors?: Partial<Record<GoalFormField, string>>;
    };

const NOT_SIGNED_IN: GoalActionResult = {
  ok: false,
  error: "You must be signed in to change your goals.",
};

const goalIdSchema = z.string().uuid();
const goalStatusSchema = z.enum(["active", "paused", "completed", "cancelled"]);

/** Goals appear on all three screens, so all three are refreshed. */
function revalidateGoals() {
  revalidatePath("/goals");
  revalidatePath("/budgets");
  revalidatePath("/dashboard");
}

/** Turns a failed goal write into something safe and useful to show. */
function failure(error: unknown, fallback: string): GoalActionResult {
  if (error instanceof BucketGoalFundingError) {
    return {
      ok: false,
      error: error.message,
      fieldErrors: { fundingBucketId: error.message },
    };
  }
  if (error instanceof GoalRuleError) {
    const field = error.message.startsWith("Choose one of your debts")
      ? "linkedDebtId"
      : "goalType";
    return {
      ok: false,
      error: error.message,
      fieldErrors: { [field]: error.message },
    };
  }
  if (error instanceof GoalNotFoundError) {
    return {
      ok: false,
      error:
        "That goal can no longer be changed. Refresh the page and try again.",
    };
  }
  return { ok: false, error: fallback };
}

/**
 * Creates a goal or edits one, including which bucket funds it. Editing a
 * goal never changes a bucket's amount. Authenticate, validate, delegate.
 */
export async function saveGoalAction(
  input: GoalFormInput,
): Promise<GoalActionResult> {
  const user = await getUser();
  if (!user) return NOT_SIGNED_IN;
  if (!(await withinRateLimit("write"))) return TOO_MANY_CHANGES;

  const parsed = goalFormSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: "Check the highlighted fields.",
      fieldErrors: goalFormFieldErrors(parsed.error),
    };
  }

  const supabase = (await createClient()) as unknown as AppSupabaseClient;
  try {
    await GoalsService.withSupabaseClient(supabase).saveGoal(
      user.id,
      parsed.data,
    );
  } catch (error) {
    return failure(
      error,
      "Could not save the goal. Nothing was changed — please try again.",
    );
  }

  revalidateGoals();
  return { ok: true };
}

/**
 * Pauses, resumes, completes, archives, or reactivates a goal. Completing or
 * archiving releases its funding bucket, which stays in the plan.
 */
export async function setGoalStatusAction(
  goalId: string,
  status: string,
): Promise<GoalActionResult> {
  const user = await getUser();
  if (!user) return NOT_SIGNED_IN;
  if (!(await withinRateLimit("write"))) return TOO_MANY_CHANGES;

  const parsedId = goalIdSchema.safeParse(goalId);
  const parsedStatus = goalStatusSchema.safeParse(status);
  if (!parsedId.success || !parsedStatus.success) {
    return failure(new GoalNotFoundError(), "");
  }

  const supabase = (await createClient()) as unknown as AppSupabaseClient;
  try {
    await GoalsService.withSupabaseClient(supabase).setStatus(
      user.id,
      parsedId.data,
      parsedStatus.data,
    );
  } catch (error) {
    return failure(
      error,
      "Could not update the goal. Nothing was changed — please try again.",
    );
  }

  revalidateGoals();
  return { ok: true };
}
