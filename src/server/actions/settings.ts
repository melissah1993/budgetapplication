"use server";

import { revalidatePath } from "next/cache";
import { getUser } from "@/lib/supabase/get-user";
import {
  TOO_MANY_CHANGES,
  withinRateLimit,
} from "@/server/security/rate-limit";
import { createClient } from "@/lib/supabase/server";
import { cashBufferSchema } from "@/lib/validation/cash-buffer";
import { SupabaseProfilesRepository } from "@/server/repositories/profiles-repository";
import type { AppSupabaseClient } from "@/server/supabase-client";

export type CashBufferActionResult =
  { ok: true } | { ok: false; error: string };

/** Saves the checking cushion Safe to Spend reserves. */
export async function setRequiredCashBufferAction(
  cents: string,
): Promise<CashBufferActionResult> {
  const user = await getUser();
  if (!user) {
    return { ok: false, error: "You must be signed in to change settings." };
  }
  if (!(await withinRateLimit("write"))) return TOO_MANY_CHANGES;

  const parsed = cashBufferSchema.safeParse(cents);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Enter an amount.",
    };
  }

  const supabase = (await createClient()) as unknown as AppSupabaseClient;
  try {
    await new SupabaseProfilesRepository(supabase).setRequiredCashBufferCents(
      user.id,
      parsed.data,
    );
  } catch {
    return {
      ok: false,
      error: "Could not save the cash buffer. Nothing was changed.",
    };
  }

  revalidatePath("/settings");
  revalidatePath("/dashboard");
  return { ok: true };
}
