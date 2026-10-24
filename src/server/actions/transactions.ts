"use server";

import { revalidatePath } from "next/cache";
import { logError, logEvent } from "@/lib/logger";
import { getUser } from "@/lib/supabase/get-user";
import {
  TOO_MANY_CHANGES,
  withinRateLimit,
} from "@/server/security/rate-limit";
import { createClient } from "@/lib/supabase/server";
import {
  correctionSchema,
  type CorrectionInput,
} from "@/lib/validation/correction";
import {
  CorrectionRefusedError,
  TransactionNotFoundError,
} from "@/server/repositories/transactions-repository";
import {
  CorrectionNotAllowedError,
  CorrectionService,
} from "@/server/services/correction-service";
import type { AppSupabaseClient } from "@/server/supabase-client";

export type CorrectionResult =
  { ok: true; corrected: number } | { ok: false; error: string };

const PROBLEM_MESSAGES = {
  type_not_allowed:
    "That type would change which way the money moved, or the transaction is a matched transfer.",
  bucket_not_allowed:
    "Only spending, refunds, reimbursements, and loan payments go in a bucket.",
  bucket_not_active: "That bucket is archived. Choose an active bucket.",
  no_merchant:
    "This description has no merchant name to remember. Save it without remembering.",
} as const;

/**
 * Corrects one or more transactions from the ledger. Authenticate,
 * validate, delegate; the database audits every change. Logs carry counts,
 * never descriptions or amounts.
 */
export async function correctTransactionsAction(
  input: CorrectionInput,
): Promise<CorrectionResult> {
  const user = await getUser();
  if (!user) {
    return {
      ok: false,
      error: "You must be signed in to change transactions.",
    };
  }
  if (!(await withinRateLimit("write"))) return TOO_MANY_CHANGES;
  const parsed = correctionSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error:
        parsed.error.issues[0]?.message ?? "That change could not be read.",
    };
  }

  const supabase = (await createClient()) as unknown as AppSupabaseClient;
  try {
    const corrected = await CorrectionService.withSupabaseClient(
      supabase,
    ).correct(user.id, parsed.data);
    logEvent("transactions.corrected", { count: corrected });
    revalidatePath("/transactions");
    revalidatePath("/budgets");
    revalidatePath("/dashboard");
    return { ok: true, corrected };
  } catch (error) {
    if (error instanceof CorrectionNotAllowedError) {
      return { ok: false, error: PROBLEM_MESSAGES[error.problem] };
    }
    if (error instanceof TransactionNotFoundError) {
      return {
        ok: false,
        error:
          "Some of those transactions no longer exist. Refresh and try again.",
      };
    }
    if (error instanceof CorrectionRefusedError) {
      return {
        ok: false,
        error:
          "That change isn't allowed for this transaction. Nothing was changed.",
      };
    }
    logError("transactions.correct_failed", error);
    return {
      ok: false,
      error:
        "Could not save the change. Nothing was changed — please try again.",
    };
  }
}
