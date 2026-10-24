"use server";

import { getUser } from "@/lib/supabase/get-user";
import {
  TOO_MANY_CHANGES,
  withinRateLimit,
} from "@/server/security/rate-limit";
import { createClient } from "@/lib/supabase/server";
import {
  setupFieldErrors,
  setupPlanSchema,
  type SetupFieldError,
} from "@/lib/validation/setup-plan";
import {
  SetupPlanRuleError,
  SetupService,
} from "@/server/services/setup-service";
import type { CategoryKey } from "@/domain/categorization/categories";
import type { AppSupabaseClient } from "@/server/supabase-client";

/** Serializable bucket sent from the setup wizard (money in whole dollars). */
export interface SetupBucketInput {
  id: string;
  name: string;
  monthlyTarget: number;
  type: "essential" | "discretionary" | "savings" | "debt";
  limitMode: "none" | "soft" | "hard";
  /** Statement-first onboarding: the suggestion categories this bucket covers. */
  categoryKeys?: CategoryKey[];
}

/** Serializable goal sent from the setup wizard (money in whole dollars). */
export interface SetupGoalInput {
  id: string;
  name: string;
  type:
    | "emergency_fund"
    | "debt_payoff"
    | "savings"
    | "future_purchase"
    | "travel"
    | "home_project"
    | "retirement"
    | "custom";
  targetAmount: number;
  currentAmount: number;
  targetDate: string;
  priority: "high" | "medium" | "low";
  fundingBucketId: string | null;
}

export interface SetupPlanInput {
  buckets: SetupBucketInput[];
  goals: SetupGoalInput[];
}

export type SaveSetupResult =
  | { ok: true; alreadyOnboarded?: boolean }
  | { ok: false; error: string; fieldErrors?: SetupFieldError[] };

/**
 * Persists the first-run financial plan (budget buckets with monthly targets,
 * goals, and their funding links) for the signed-in user.
 *
 * Authenticate, validate, delegate: the write itself is one database
 * transaction (`save_setup_plan`), so it either saves the whole plan or
 * changes nothing. Idempotent — a user who is already onboarded gets
 * `alreadyOnboarded` and no writes.
 */
export async function saveSetupPlan(
  plan: SetupPlanInput,
): Promise<SaveSetupResult> {
  const user = await getUser();
  if (!user) {
    return { ok: false, error: "You must be signed in to save your plan." };
  }
  if (!(await withinRateLimit("write"))) return TOO_MANY_CHANGES;

  const parsed = setupPlanSchema.safeParse(plan);
  if (!parsed.success) {
    const fieldErrors = setupFieldErrors(parsed.error, plan);
    return {
      ok: false,
      error: fieldErrors[0]?.message ?? "Your plan could not be read.",
      fieldErrors,
    };
  }

  const supabase = (await createClient()) as unknown as AppSupabaseClient;

  try {
    const outcome = await SetupService.withSupabaseClient(supabase).savePlan(
      user.id,
      parsed.data,
      new Date(),
    );

    if (outcome === "already_onboarded") {
      return { ok: true, alreadyOnboarded: true };
    }
  } catch (error) {
    if (error instanceof SetupPlanRuleError) {
      return { ok: false, error: error.message };
    }
    return {
      ok: false,
      error:
        "Could not save your plan. Nothing was changed — please try again.",
    };
  }

  // No revalidatePath here. Revalidating makes Next re-render the current
  // route, /setup, which redirects an onboarded user to the dashboard; that
  // raced the completion step and sometimes skipped it. The dashboard is
  // dynamic, so it is rendered fresh when the user goes there anyway.
  return { ok: true };
}
