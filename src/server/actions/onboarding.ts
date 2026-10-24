"use server";

import { getUser } from "@/lib/supabase/get-user";
import {
  TOO_MANY_CHANGES,
  withinRateLimit,
} from "@/server/security/rate-limit";
import { createClient } from "@/lib/supabase/server";
import { logError, logEvent } from "@/lib/logger";
import {
  importBatchSchema,
  type ImportBatchInput,
} from "@/lib/validation/import";
import {
  setupFieldErrors,
  setupPlanSchema,
  type SetupFieldError,
} from "@/lib/validation/setup-plan";
import {
  ImportBatchRejectedError,
  OnboardingService,
} from "@/server/services/onboarding-service";
import { SetupPlanRuleError } from "@/server/services/setup-service";
import type { AppSupabaseClient } from "@/server/supabase-client";
import type { SetupPlanInput } from "./setup";

export interface StatementOnboardingInput {
  plan: SetupPlanInput;
  /** Null saves the plan only ("Use for setup only", D1). */
  batch: ImportBatchInput | null;
}

export type StatementOnboardingResult =
  | { ok: true; alreadyOnboarded: boolean; inserted: number; skipped: number }
  | { ok: false; error: string; fieldErrors?: SetupFieldError[] };

/**
 * Saves statement-first onboarding: the approved plan and the approved
 * transactions, in one transaction (statement-onboarding.md §4).
 *
 * Authenticate, validate, delegate. The browser sends normalized rows only;
 * the service re-checks every one before anything is written. Logs carry
 * counts, never row content.
 */
export async function completeStatementOnboardingAction(
  input: StatementOnboardingInput,
): Promise<StatementOnboardingResult> {
  const user = await getUser();
  if (!user) {
    return { ok: false, error: "You must be signed in to save your plan." };
  }
  if (!(await withinRateLimit("write"))) return TOO_MANY_CHANGES;

  const plan = setupPlanSchema.safeParse(input?.plan);
  if (!plan.success) {
    const fieldErrors = setupFieldErrors(plan.error, input?.plan);
    return {
      ok: false,
      error: fieldErrors[0]?.message ?? "Your plan could not be read.",
      fieldErrors,
    };
  }

  let batch: ImportBatchInput | null = null;
  if (input?.batch !== null) {
    const parsed = importBatchSchema.safeParse(input?.batch);
    if (!parsed.success) {
      return {
        ok: false,
        error:
          "Your transactions could not be read. Re-read the statements and try again.",
      };
    }
    batch = parsed.data;
  }

  const supabase = (await createClient()) as unknown as AppSupabaseClient;
  try {
    const outcome = await OnboardingService.withSupabaseClient(
      supabase,
    ).complete(user.id, plan.data, batch, new Date());
    logEvent("onboarding.statement_completed", {
      status: outcome.status,
      insertedCount: outcome.inserted,
      skippedCount: outcome.skipped,
    });
    return {
      ok: true,
      alreadyOnboarded: outcome.status === "already_onboarded",
      inserted: outcome.inserted,
      skipped: outcome.skipped,
    };
  } catch (error) {
    if (error instanceof SetupPlanRuleError) {
      return { ok: false, error: error.message };
    }
    if (error instanceof ImportBatchRejectedError) {
      logError("onboarding.batch_rejected", error, {
        reason: error.detail.reason,
      });
      return {
        ok: false,
        error:
          "Some transactions could not be verified, so nothing was saved. Re-read the statements and try again.",
      };
    }
    logError("onboarding.save_failed", error);
    return {
      ok: false,
      error:
        "Could not save your plan. Nothing was changed — please try again.",
    };
  }
}
