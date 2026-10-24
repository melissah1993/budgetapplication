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
  payScheduleFieldErrors,
  payScheduleFormSchema,
  type PayScheduleFormField,
  type PayScheduleFormInput,
} from "@/lib/validation/pay-schedule";
import { PayScheduleNotFoundError } from "@/server/repositories/paychecks-repository";
import {
  PayScheduleDateError,
  PaySchedulesService,
} from "@/server/services/pay-schedules-service";
import {
  paycheckOutcomeFieldErrors,
  paycheckOutcomeSchema,
  type PaycheckOutcomeField,
  type PaycheckOutcomeInput,
} from "@/lib/validation/paycheck";
import {
  PaycheckDateError,
  PaychecksService,
} from "@/server/services/paychecks-service";
import { resolveUserToday } from "@/server/services/user-today";
import type { AppSupabaseClient } from "@/server/supabase-client";

export type PayScheduleActionResult =
  | { ok: true }
  | {
      ok: false;
      error: string;
      fieldErrors?: Partial<Record<PayScheduleFormField, string>>;
    };

const NOT_SIGNED_IN: PayScheduleActionResult = {
  ok: false,
  error: "You must be signed in to change your pay schedules.",
};

const GONE: PayScheduleActionResult = {
  ok: false,
  error:
    "That pay schedule can no longer be changed. Refresh the page and try again.",
};

const scheduleIdSchema = z.string().uuid();

/** The next payday ends Safe to Spend's horizon, so the dashboard refreshes too. */
function revalidatePaychecks() {
  revalidatePath("/paychecks");
  // Bills show which paycheck funds them.
  revalidatePath("/bills");
  revalidatePath("/dashboard");
}

function failure(error: unknown, fallback: string): PayScheduleActionResult {
  if (error instanceof PayScheduleDateError) {
    return {
      ok: false,
      error: error.message,
      fieldErrors: { anchorDate: error.message },
    };
  }
  if (error instanceof PayScheduleNotFoundError) return GONE;
  return { ok: false, error: fallback };
}

/**
 * Creates a pay schedule or edits one. Authenticate, validate, delegate.
 *
 * `revalidate: false` is for the setup wizard. Revalidating from `/setup`
 * re-renders that route, which redirects an onboarded user to the dashboard
 * and skips the completion step. See `saveSetupPlan`.
 */
export async function savePayScheduleAction(
  input: PayScheduleFormInput,
  options?: { revalidate?: boolean },
): Promise<PayScheduleActionResult> {
  const user = await getUser();
  if (!user) return NOT_SIGNED_IN;
  if (!(await withinRateLimit("write"))) return TOO_MANY_CHANGES;

  const parsed = payScheduleFormSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: "Check the highlighted fields.",
      fieldErrors: payScheduleFieldErrors(parsed.error),
    };
  }

  const supabase = (await createClient()) as unknown as AppSupabaseClient;
  try {
    const today = await resolveUserToday(supabase, user.id, new Date());
    await PaySchedulesService.withSupabaseClient(supabase).save(
      user.id,
      parsed.data,
      today,
    );
  } catch (error) {
    return failure(
      error,
      "Could not save the pay schedule. Nothing was changed — please try again.",
    );
  }

  if (options?.revalidate !== false) revalidatePaychecks();
  return { ok: true };
}

/** Pauses or resumes a schedule. A paused schedule projects no paydays. */
export async function setPayScheduleActiveAction(
  scheduleId: string,
  active: boolean,
): Promise<PayScheduleActionResult> {
  const user = await getUser();
  if (!user) return NOT_SIGNED_IN;
  if (!(await withinRateLimit("write"))) return TOO_MANY_CHANGES;

  const parsed = scheduleIdSchema.safeParse(scheduleId);
  if (!parsed.success || typeof active !== "boolean") return GONE;

  const supabase = (await createClient()) as unknown as AppSupabaseClient;
  try {
    await PaySchedulesService.withSupabaseClient(supabase).setActive(
      user.id,
      parsed.data,
      active,
    );
  } catch (error) {
    return failure(
      error,
      "Could not update the pay schedule. Nothing was changed — please try again.",
    );
  }

  revalidatePaychecks();
  return { ok: true };
}

/** Deletes a schedule. Nothing else refers to it yet. */
export async function deletePayScheduleAction(
  scheduleId: string,
): Promise<PayScheduleActionResult> {
  const user = await getUser();
  if (!user) return NOT_SIGNED_IN;
  if (!(await withinRateLimit("write"))) return TOO_MANY_CHANGES;

  const parsed = scheduleIdSchema.safeParse(scheduleId);
  if (!parsed.success) return GONE;

  const supabase = (await createClient()) as unknown as AppSupabaseClient;
  try {
    await PaySchedulesService.withSupabaseClient(supabase).delete(
      user.id,
      parsed.data,
    );
  } catch (error) {
    return failure(
      error,
      "Could not delete the pay schedule. Nothing was changed — please try again.",
    );
  }

  revalidatePaychecks();
  return { ok: true };
}

export type PaycheckActionResult =
  | { ok: true }
  | {
      ok: false;
      error: string;
      fieldErrors?: Partial<Record<PaycheckOutcomeField, string>>;
    };

const isoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/**
 * Records a payday as received (a date and the amount that arrived) or
 * skipped. Expected pay is never counted as cash; received pay can be.
 */
export async function recordPaycheckAction(
  input: PaycheckOutcomeInput,
): Promise<PaycheckActionResult> {
  const user = await getUser();
  if (!user) return NOT_SIGNED_IN;
  if (!(await withinRateLimit("write"))) return TOO_MANY_CHANGES;

  const parsed = paycheckOutcomeSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: "Check the highlighted fields.",
      fieldErrors: paycheckOutcomeFieldErrors(parsed.error),
    };
  }

  const supabase = (await createClient()) as unknown as AppSupabaseClient;
  try {
    const today = await resolveUserToday(supabase, user.id, new Date());
    await PaychecksService.withSupabaseClient(supabase).record(
      user.id,
      parsed.data,
      today,
    );
  } catch (error) {
    if (error instanceof PaycheckDateError) {
      return error.field === "receivedOn"
        ? {
            ok: false,
            error: error.message,
            fieldErrors: { receivedOn: error.message },
          }
        : { ok: false, error: error.message };
    }
    if (error instanceof PayScheduleNotFoundError) return GONE;
    return {
      ok: false,
      error:
        "Could not record the paycheck. Nothing was changed — please try again.",
    };
  }

  revalidatePaychecks();
  return { ok: true };
}

/** Makes a payday expected again. */
export async function undoPaycheckAction(
  scheduleId: string,
  expectedOn: string,
): Promise<PaycheckActionResult> {
  const user = await getUser();
  if (!user) return NOT_SIGNED_IN;
  if (!(await withinRateLimit("write"))) return TOO_MANY_CHANGES;

  if (
    !scheduleIdSchema.safeParse(scheduleId).success ||
    !isoDateSchema.safeParse(expectedOn).success
  ) {
    return GONE;
  }

  const supabase = (await createClient()) as unknown as AppSupabaseClient;
  try {
    await PaychecksService.withSupabaseClient(supabase).undo(
      user.id,
      scheduleId,
      expectedOn,
    );
  } catch {
    return {
      ok: false,
      error:
        "Could not update the paycheck. Nothing was changed — please try again.",
    };
  }

  revalidatePaychecks();
  return { ok: true };
}
