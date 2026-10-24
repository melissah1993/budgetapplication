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
  accountFormFieldErrors,
  accountFormSchema,
  type AccountFormField,
  type AccountFormInput,
} from "@/lib/validation/account";
import {
  AccountNotFoundError,
  AccountRoleMismatchError,
} from "@/server/repositories/accounts-repository";
import { AccountsService } from "@/server/services/accounts-service";
import type { AppSupabaseClient } from "@/server/supabase-client";

export type AccountActionResult =
  | { ok: true }
  | {
      ok: false;
      error: string;
      fieldErrors?: Partial<Record<AccountFormField, string>>;
    };

const NOT_SIGNED_IN: AccountActionResult = {
  ok: false,
  error: "You must be signed in to change your accounts.",
};

const accountIdSchema = z.string().uuid();

/** Accounts feed Safe to Spend on the dashboard, so both are refreshed. */
function revalidateAccounts() {
  revalidatePath("/accounts");
  revalidatePath("/dashboard");
}

function failure(error: unknown, fallback: string): AccountActionResult {
  if (error instanceof AccountRoleMismatchError) {
    return {
      ok: false,
      error: error.message,
      fieldErrors: { role: error.message },
    };
  }
  if (error instanceof AccountNotFoundError) {
    return {
      ok: false,
      error:
        "That account can no longer be changed. Refresh the page and try again.",
    };
  }
  return { ok: false, error: fallback };
}

/** Creates an account or edits one. Authenticate, validate, delegate. */
export async function saveAccountAction(
  input: AccountFormInput,
): Promise<AccountActionResult> {
  const user = await getUser();
  if (!user) return NOT_SIGNED_IN;
  if (!(await withinRateLimit("write"))) return TOO_MANY_CHANGES;

  const parsed = accountFormSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: "Check the highlighted fields.",
      fieldErrors: accountFormFieldErrors(parsed.error),
    };
  }

  const supabase = (await createClient()) as unknown as AppSupabaseClient;
  try {
    await AccountsService.withSupabaseClient(supabase).saveAccount(
      user.id,
      parsed.data,
    );
  } catch (error) {
    return failure(
      error,
      "Could not save the account. Nothing was changed — please try again.",
    );
  }

  revalidateAccounts();
  return { ok: true };
}

/** Closes or reopens an account. Closed accounts stay in history. */
export async function setAccountClosedAction(
  accountId: string,
  closed: boolean,
): Promise<AccountActionResult> {
  const user = await getUser();
  if (!user) return NOT_SIGNED_IN;
  if (!(await withinRateLimit("write"))) return TOO_MANY_CHANGES;

  const parsed = accountIdSchema.safeParse(accountId);
  if (!parsed.success || typeof closed !== "boolean") {
    return failure(new AccountNotFoundError(), "");
  }

  const supabase = (await createClient()) as unknown as AppSupabaseClient;
  try {
    await AccountsService.withSupabaseClient(supabase).setClosed(
      user.id,
      parsed.data,
      closed,
    );
  } catch (error) {
    return failure(
      error,
      "Could not update the account. Nothing was changed — please try again.",
    );
  }

  revalidateAccounts();
  return { ok: true };
}
