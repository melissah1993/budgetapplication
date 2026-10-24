"use server";

import { revalidatePath } from "next/cache";
import { z } from "@/lib/validation/zod";
import { ImportNotFoundError } from "@/server/repositories/imports-repository";

import { getUser } from "@/lib/supabase/get-user";
import {
  TOO_MANY_CHANGES,
  withinRateLimit,
} from "@/server/security/rate-limit";
import { createClient } from "@/lib/supabase/server";
import { logError, logEvent } from "@/lib/logger";
import {
  existingHashesSchema,
  importBatchSchema,
  type ExistingHashesInput,
  type ImportBatchInput,
} from "@/lib/validation/import";
import { ImportService } from "@/server/services/import-service";
import { ImportBatchRejectedError } from "@/server/services/onboarding-service";
import type { AppSupabaseClient } from "@/server/supabase-client";

const importIdSchema = z.string().uuid();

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

export type DeleteImportResult =
  { ok: true; deleted: number } | { ok: false; error: string };

/**
 * Deletes an import and its transactions after the user confirmed it in
 * the UI (rules.md Security #9, Transactions #13). The database records the
 * deletion in the audit trail, with ids and a count only.
 */
export async function deleteImportAction(
  importId: string,
): Promise<DeleteImportResult> {
  const user = await getUser();
  if (!user) {
    return { ok: false, error: "You must be signed in to delete an import." };
  }
  if (!(await withinRateLimit("write"))) return TOO_MANY_CHANGES;
  if (!importIdSchema.safeParse(importId).success) {
    return { ok: false, error: "That import could not be found." };
  }

  const supabase = (await createClient()) as unknown as AppSupabaseClient;
  try {
    const deleted =
      await ImportService.withSupabaseClient(supabase).deleteImport(importId);
    revalidatePath("/imports");
    revalidatePath("/transactions");
    revalidatePath("/dashboard");
    return { ok: true, deleted };
  } catch (error) {
    if (error instanceof ImportNotFoundError) {
      return { ok: false, error: "That import could not be found." };
    }
    return {
      ok: false,
      error: "Could not delete the import. Please try again.",
    };
  }
}

export type CommitImportResult =
  | { ok: true; inserted: number; skipped: number }
  | { ok: false; error: string };

/**
 * Saves statements imported after onboarding (ONB-14). The browser sends
 * normalized rows only; the service re-checks every one before the single
 * `commit_import_batch` call. Logs carry counts, never row content.
 */
export async function commitImportAction(
  input: ImportBatchInput,
): Promise<CommitImportResult> {
  const user = await getUser();
  if (!user) {
    return { ok: false, error: "You must be signed in to import statements." };
  }
  if (!(await withinRateLimit("write"))) return TOO_MANY_CHANGES;
  const parsed = importBatchSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error:
        "Your transactions could not be read. Re-read the statements and try again.",
    };
  }

  const supabase = (await createClient()) as unknown as AppSupabaseClient;
  try {
    const outcome = await ImportService.withSupabaseClient(
      supabase,
    ).commitBatch(user.id, parsed.data, new Date());
    logEvent("imports.committed", {
      insertedCount: outcome.inserted,
      skippedCount: outcome.skipped,
    });
    revalidatePath("/imports");
    revalidatePath("/transactions");
    revalidatePath("/dashboard");
    return { ok: true, inserted: outcome.inserted, skipped: outcome.skipped };
  } catch (error) {
    if (error instanceof ImportBatchRejectedError) {
      logError("imports.batch_rejected", error, {
        reason: error.detail.reason,
      });
      return {
        ok: false,
        error:
          "Some transactions could not be verified, so nothing was saved. Re-read the statements and try again.",
      };
    }
    logError("imports.commit_failed", error);
    return {
      ok: false,
      error:
        "Could not save the import. Nothing was changed — please try again.",
    };
  }
}
