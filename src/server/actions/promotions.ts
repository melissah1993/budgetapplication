"use server";

import { revalidatePath } from "next/cache";
import { getUser } from "@/lib/supabase/get-user";
import {
  TOO_MANY_CHANGES,
  withinRateLimit,
} from "@/server/security/rate-limit";
import { createClient } from "@/lib/supabase/server";
import {
  promotionFieldErrors,
  promotionFormSchema,
  type PromotionFormField,
  type PromotionFormInput,
} from "@/lib/validation/promotion";
import { PromotionNotFoundError } from "@/server/repositories/debt-promotions-repository";
import {
  PromotionDebtError,
  PromotionsService,
} from "@/server/services/promotions-service";
import type { AppSupabaseClient } from "@/server/supabase-client";

export type PromotionActionResult =
  | { ok: true }
  | {
      ok: false;
      error: string;
      fieldErrors?: Partial<Record<PromotionFormField, string>>;
    };

const NOT_SIGNED_IN: PromotionActionResult = {
  ok: false,
  error: "You must be signed in to change a promotional balance.",
};

const GONE: PromotionActionResult = {
  ok: false,
  error:
    "That promotional balance can no longer be changed. Refresh the page and try again.",
};

export async function savePromotionAction(
  input: PromotionFormInput,
): Promise<PromotionActionResult> {
  const user = await getUser();
  if (!user) return NOT_SIGNED_IN;
  if (!(await withinRateLimit("write"))) return TOO_MANY_CHANGES;

  const parsed = promotionFormSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: "Check the highlighted fields.",
      fieldErrors: promotionFieldErrors(parsed.error),
    };
  }

  const supabase = (await createClient()) as unknown as AppSupabaseClient;
  try {
    const form = parsed.data;
    await PromotionsService.withSupabaseClient(supabase).save(user.id, {
      id: form.id,
      debtId: form.debtId,
      balanceCents: form.balance,
      expiresOn: form.expiresOn,
      isDeferredInterest: form.isDeferredInterest,
    });
  } catch (error) {
    if (error instanceof PromotionNotFoundError) return GONE;
    if (error instanceof PromotionDebtError) {
      return {
        ok: false,
        error: error.message,
        fieldErrors: { debtId: error.message },
      };
    }
    return {
      ok: false,
      error: "Could not save the promotional balance. Nothing was changed.",
    };
  }

  revalidatePath("/debts");
  return { ok: true };
}
