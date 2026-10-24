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
  billFieldErrors,
  billFormSchema,
  type BillFormField,
  type BillFormInput,
} from "@/lib/validation/bill";
import { BillNotFoundError } from "@/server/repositories/bills-repository";
import {
  BillAccountError,
  BillScheduleError,
  BillsService,
} from "@/server/services/bills-service";
import type { AppSupabaseClient } from "@/server/supabase-client";

export type BillActionResult =
  | { ok: true }
  | {
      ok: false;
      error: string;
      fieldErrors?: Partial<Record<BillFormField, string>>;
    };

const NOT_SIGNED_IN: BillActionResult = {
  ok: false,
  error: "You must be signed in to change your bills.",
};

const GONE: BillActionResult = {
  ok: false,
  error: "That bill can no longer be changed. Refresh the page and try again.",
};

const billIdSchema = z.string().uuid();

/** Bills feed Safe to Spend on the dashboard, so both are refreshed. */
function revalidateBills() {
  revalidatePath("/bills");
  // Paydays list the bills they cover.
  revalidatePath("/paychecks");
  revalidatePath("/dashboard");
}

function failure(error: unknown, fallback: string): BillActionResult {
  if (error instanceof BillAccountError) {
    return {
      ok: false,
      error: error.message,
      fieldErrors: { paymentAccountId: error.message },
    };
  }
  if (error instanceof BillScheduleError) {
    return {
      ok: false,
      error: error.message,
      fieldErrors: { scheduleId: error.message },
    };
  }
  if (error instanceof BillNotFoundError) return GONE;
  return { ok: false, error: fallback };
}

/**
 * Creates a bill or edits one. Authenticate, validate, delegate.
 *
 * `revalidate: false` is for the setup wizard. Revalidating from `/setup`
 * re-renders that route, which redirects an onboarded user to the dashboard
 * and skips the completion step. See `saveSetupPlan`.
 */
export async function saveBillAction(
  input: BillFormInput,
  options?: { revalidate?: boolean },
): Promise<BillActionResult> {
  const user = await getUser();
  if (!user) return NOT_SIGNED_IN;
  if (!(await withinRateLimit("write"))) return TOO_MANY_CHANGES;

  const parsed = billFormSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: "Check the highlighted fields.",
      fieldErrors: billFieldErrors(parsed.error),
    };
  }

  const supabase = (await createClient()) as unknown as AppSupabaseClient;
  try {
    await BillsService.withSupabaseClient(supabase).save(user.id, parsed.data);
  } catch (error) {
    return failure(
      error,
      "Could not save the bill. Nothing was changed — please try again.",
    );
  }

  if (options?.revalidate !== false) revalidateBills();
  return { ok: true };
}

/** Pauses or resumes a bill. A paused bill has no due dates. */
export async function setBillActiveAction(
  billId: string,
  active: boolean,
): Promise<BillActionResult> {
  const user = await getUser();
  if (!user) return NOT_SIGNED_IN;
  if (!(await withinRateLimit("write"))) return TOO_MANY_CHANGES;

  const parsed = billIdSchema.safeParse(billId);
  if (!parsed.success || typeof active !== "boolean") return GONE;

  const supabase = (await createClient()) as unknown as AppSupabaseClient;
  try {
    await BillsService.withSupabaseClient(supabase).setActive(
      user.id,
      parsed.data,
      active,
    );
  } catch (error) {
    return failure(
      error,
      "Could not update the bill. Nothing was changed — please try again.",
    );
  }

  revalidateBills();
  return { ok: true };
}

/** Deletes a bill. */
export async function deleteBillAction(
  billId: string,
): Promise<BillActionResult> {
  const user = await getUser();
  if (!user) return NOT_SIGNED_IN;
  if (!(await withinRateLimit("write"))) return TOO_MANY_CHANGES;

  const parsed = billIdSchema.safeParse(billId);
  if (!parsed.success) return GONE;

  const supabase = (await createClient()) as unknown as AppSupabaseClient;
  try {
    await BillsService.withSupabaseClient(supabase).delete(
      user.id,
      parsed.data,
    );
  } catch (error) {
    return failure(
      error,
      "Could not delete the bill. Nothing was changed — please try again.",
    );
  }

  revalidateBills();
  return { ok: true };
}
