"use server";

import { revalidatePath } from "next/cache";
import { z } from "@/lib/validation/zod";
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
  manualTransactionFieldErrors,
  manualTransactionSchema,
  type ManualTransactionField,
  type ManualTransactionInput,
} from "@/lib/validation/manual-transaction";
import {
  CorrectionNotAllowedError,
  CorrectionService,
} from "@/server/services/correction-service";
import {
  ManualEntryRefusedError,
  ManualTransactionService,
} from "@/server/services/manual-transaction-service";
import { resolveUserToday } from "@/server/services/user-today";
import type { AppSupabaseClient } from "@/server/supabase-client";
import type { ManualEntryProblem } from "@/domain/cash-flow/manual-entry";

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

export type ManualTransactionResult =
  | { ok: true; added: number }
  | {
      ok: false;
      error: string;
      fieldErrors?: Partial<Record<ManualTransactionField, string>>;
    };

const ENTRY_MESSAGES: Record<
  ManualEntryProblem,
  { error: string; field?: ManualTransactionField }
> = {
  unknown_account: {
    error: "That account is closed or no longer exists. Choose another.",
    field: "accountId",
  },
  kind_not_allowed: {
    error: "That kind of transaction doesn't fit this account.",
    field: "accountId",
  },
  missing_target: {
    error: "Choose the account the money went to.",
    field: "toAccountId",
  },
  same_account: {
    error: "Money moves between two different accounts.",
    field: "toAccountId",
  },
  target_not_allowed: {
    error:
      "A card payment goes to a credit card, a loan payment to a loan or mortgage, and a transfer to a cash or savings account.",
    field: "toAccountId",
  },
  bucket_not_allowed: {
    error:
      "Only spending, refunds, and reimbursements go in a bucket when you add them.",
  },
  unknown_bucket: {
    error: "That bucket is archived. Choose an active bucket.",
  },
  future_date: {
    error: "Add a transaction once it has happened.",
    field: "occurredOn",
  },
  not_positive: { error: "Enter the amount, such as 12.50.", field: "amount" },
};

function revalidateLedger() {
  revalidatePath("/transactions");
  revalidatePath("/budgets");
  revalidatePath("/dashboard");
}

/**
 * Adds a transaction typed in by hand (rules.md Transactions #14). Money
 * moved between two of the user's accounts is saved as two linked rows.
 * Logs carry counts, never descriptions or amounts.
 */
export async function addManualTransactionAction(
  input: ManualTransactionInput,
): Promise<ManualTransactionResult> {
  const user = await getUser();
  if (!user) {
    return { ok: false, error: "You must be signed in to add transactions." };
  }
  if (!(await withinRateLimit("write"))) return TOO_MANY_CHANGES;
  const parsed = manualTransactionSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: "Check the highlighted fields.",
      fieldErrors: manualTransactionFieldErrors(parsed.error),
    };
  }

  const supabase = (await createClient()) as unknown as AppSupabaseClient;
  try {
    const today = await resolveUserToday(supabase, user.id, new Date());
    const added = await ManualTransactionService.withSupabaseClient(
      supabase,
    ).add(user.id, parsed.data, today);
    logEvent("transactions.added", { count: added });
    revalidateLedger();
    return { ok: true, added };
  } catch (error) {
    if (
      error instanceof ManualEntryRefusedError &&
      error.problem !== "not_manual"
    ) {
      const { error: message, field } = ENTRY_MESSAGES[error.problem];
      return {
        ok: false,
        error: message,
        ...(field ? { fieldErrors: { [field]: message } } : {}),
      };
    }
    logError("transactions.add_failed", error);
    return {
      ok: false,
      error:
        "Could not add the transaction. Nothing was saved — please try again.",
    };
  }
}

export type VoidManualTransactionResult =
  { ok: true } | { ok: false; error: string };

/**
 * Voids a transaction the user typed in, with the other side of a
 * movement. The row stays in the ledger, marked voided, and never counts;
 * the database audits the change.
 */
export async function voidManualTransactionAction(
  id: string,
): Promise<VoidManualTransactionResult> {
  const user = await getUser();
  if (!user) {
    return {
      ok: false,
      error: "You must be signed in to change transactions.",
    };
  }
  if (!(await withinRateLimit("write"))) return TOO_MANY_CHANGES;
  const parsed = z.string().uuid().safeParse(id);
  if (!parsed.success) {
    return { ok: false, error: "That transaction could not be found." };
  }

  const supabase = (await createClient()) as unknown as AppSupabaseClient;
  try {
    const voided = await ManualTransactionService.withSupabaseClient(
      supabase,
    ).void(user.id, parsed.data);
    logEvent("transactions.voided", { count: voided });
    revalidateLedger();
    return { ok: true };
  } catch (error) {
    if (error instanceof ManualEntryRefusedError) {
      return {
        ok: false,
        error: "Only a transaction you added yourself can be voided here.",
      };
    }
    if (error instanceof TransactionNotFoundError) {
      return {
        ok: false,
        error: "That transaction no longer exists. Refresh and try again.",
      };
    }
    logError("transactions.void_failed", error);
    return {
      ok: false,
      error:
        "Could not void the transaction. Nothing was changed — please try again.",
    };
  }
}
