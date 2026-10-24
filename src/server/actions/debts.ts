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
  debtFieldErrors,
  debtFormSchema,
  type DebtFormField,
  type DebtFormInput,
} from "@/lib/validation/debt";
import { DebtNotFoundError } from "@/server/repositories/debts-repository";
import {
  DebtAccountError,
  DebtsService,
} from "@/server/services/debts-service";
import { resolveUserToday } from "@/server/services/user-today";
import type { AppSupabaseClient } from "@/server/supabase-client";

export type DebtActionResult =
  | { ok: true }
  | {
      ok: false;
      error: string;
      fieldErrors?: Partial<Record<DebtFormField, string>>;
    };

const NOT_SIGNED_IN: DebtActionResult = {
  ok: false,
  error: "You must be signed in to change your debts.",
};

const GONE: DebtActionResult = {
  ok: false,
  error: "That debt can no longer be changed. Refresh the page and try again.",
};

const debtIdSchema = z.string().uuid();

export async function saveDebtAction(
  input: DebtFormInput,
): Promise<DebtActionResult> {
  const user = await getUser();
  if (!user) return NOT_SIGNED_IN;
  if (!(await withinRateLimit("write"))) return TOO_MANY_CHANGES;

  const parsed = debtFormSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: "Check the highlighted fields.",
      fieldErrors: debtFieldErrors(parsed.error),
    };
  }

  const supabase = (await createClient()) as unknown as AppSupabaseClient;
  const today = await resolveUserToday(supabase, user.id, new Date());
  try {
    const form = parsed.data;
    await DebtsService.withSupabaseClient(supabase).save(
      user.id,
      {
        id: form.id,
        name: form.name,
        debtType: form.debtType,
        balanceCents: form.balance,
        minimumPaymentCents: form.minimumPayment,
        aprBasisPoints: form.apr,
        effectiveOn: form.effectiveOn,
        accountId: form.accountId,
        markPaid: form.markPaid,
      },
      today,
    );
  } catch (error) {
    if (error instanceof DebtNotFoundError) return GONE;
    if (error instanceof DebtAccountError) {
      return {
        ok: false,
        error: error.message,
        fieldErrors: { accountId: error.message },
      };
    }
    return {
      ok: false,
      error: "Could not save the debt. Nothing was changed.",
    };
  }

  revalidatePath("/debts");
  revalidatePath("/dashboard");
  revalidatePath("/bills");
  return { ok: true };
}

export async function setDebtActiveAction(
  debtId: string,
  active: boolean,
): Promise<DebtActionResult> {
  const user = await getUser();
  if (!user) return NOT_SIGNED_IN;
  if (!(await withinRateLimit("write"))) return TOO_MANY_CHANGES;
  const parsed = debtIdSchema.safeParse(debtId);
  if (!parsed.success) return GONE;

  const supabase = (await createClient()) as unknown as AppSupabaseClient;
  try {
    await DebtsService.withSupabaseClient(supabase).setActive(
      user.id,
      parsed.data,
      active,
    );
  } catch (error) {
    if (error instanceof DebtNotFoundError) return GONE;
    return {
      ok: false,
      error: "Could not update the debt. Nothing was changed.",
    };
  }

  revalidatePath("/debts");
  revalidatePath("/dashboard");
  revalidatePath("/bills");
  return { ok: true };
}
