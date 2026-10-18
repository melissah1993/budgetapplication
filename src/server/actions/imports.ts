"use server";

import { getUser } from "@/lib/supabase/get-user";
import { createClient } from "@/lib/supabase/server";
import {
  existingHashesSchema,
  type ExistingHashesInput,
} from "@/lib/validation/import";
import { ImportService } from "@/server/services/import-service";
import type { AppSupabaseClient } from "@/server/supabase-client";

export type ExistingHashesResult =
  { ok: true; existing: string[] } | { ok: false; error: string };

/**
 * Which of a statement's rows are already in the ledger, by dedup hash.
 * Read-only; receives hashes and an account id, never row content.
 */
export async function existingImportHashesAction(
  input: ExistingHashesInput,
): Promise<ExistingHashesResult> {
  const user = await getUser();
  if (!user) {
    return { ok: false, error: "You must be signed in to import statements." };
  }

  const parsed = existingHashesSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error:
        "Those rows could not be checked. Re-read the statement and try again.",
    };
  }

  const supabase = (await createClient()) as unknown as AppSupabaseClient;
  try {
    const existing = await ImportService.withSupabaseClient(
      supabase,
    ).existingHashes(user.id, parsed.data.accountId, parsed.data.hashes);
    return { ok: true, existing };
  } catch {
    return {
      ok: false,
      error:
        "Could not check for transactions already imported. Please try again.",
    };
  }
}
