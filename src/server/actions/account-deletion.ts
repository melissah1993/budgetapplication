"use server";

import { redirect } from "next/navigation";
import { z } from "@/lib/validation/zod";
import { getUser } from "@/lib/supabase/get-user";
import { createClient } from "@/lib/supabase/server";
import { sendDeletionConfirmation } from "@/server/services/deletion-mail";
import type { AppSupabaseClient } from "@/server/supabase-client";

const passwordSchema = z
  .string()
  .min(1, "Enter your password.")
  .max(200, "Enter your password.");

/**
 * Confirms the password, then deletes the signed-in account. The database
 * function writes the deletion record and removes the auth user in one
 * transaction. The response never includes the password or any row.
 */
export async function deleteAccountAction(
  password: string,
): Promise<{ ok: false; error: string }> {
  const user = await getUser();
  if (!user) {
    return { ok: false, error: "You must be signed in to delete an account." };
  }

  const parsed = passwordSchema.safeParse(password);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Enter your password.",
    };
  }

  const supabase = (await createClient()) as unknown as AppSupabaseClient;
  const { error } = await supabase.rpc("delete_own_account", {
    p_password: parsed.data,
    p_reason: "user_requested",
  });
  if (error) {
    return {
      ok: false,
      error: error.message.includes("password does not match")
        ? "That password does not match."
        : "Could not delete the account. Nothing was removed.",
    };
  }

  const email = user.email;
  try {
    await supabase.auth.signOut();
  } catch {
    // The auth user is already gone.
  }
  if (email) {
    try {
      await sendDeletionConfirmation(email);
    } catch {
      // The account is already gone. The screen still says so.
    }
  }
  redirect(
    `/login?notice=${encodeURIComponent("Your account has been deleted.")}`,
  );
}
