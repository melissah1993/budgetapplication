import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  authErrorMessage,
  EXPIRED_RESET_MESSAGE,
  type AuthFlow,
} from "@/lib/auth/messages";
import { isPasswordUpdatePath } from "@/lib/auth/recovery";
import {
  RESET_GRANT_COOKIE,
  RESET_GRANT_MAX_AGE_SECONDS,
  newResetGrantToken,
  resetGrantCookieOptions,
  resetGrantHash,
} from "@/lib/auth/reset-grant";
import { safeRedirectPath } from "@/lib/auth/safe-redirect";
import { createClient } from "@/lib/supabase/server";
import type { AppSupabaseClient } from "@/server/supabase-client";

/**
 * Where email links land. Supabase burns its one-time token before redirecting
 * here, so the email link cannot be verified again. A password-reset link
 * also opens one app grant. A second arrival does not get another grant, and
 * the new password can be saved only once from the first opening.
 */
function loginUrl(
  origin: string,
  flow: AuthFlow,
  kind: "error" | "notice",
  message: string,
) {
  const params = new URLSearchParams({ [kind]: message });
  if (flow === "recovery") params.set("mode", "reset");
  return `${origin}/login?${params.toString()}`;
}

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = safeRedirectPath(searchParams.get("next")) ?? "/dashboard";
  const flow: AuthFlow = isPasswordUpdatePath(next) ? "recovery" : "callback";

  if (code) {
    const supabase = (await createClient()) as unknown as AppSupabaseClient;
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      if (flow === "recovery") {
        const token = newResetGrantToken();
        const hash = resetGrantHash(token);
        const { data: opened, error: grantError } = hash
          ? await supabase.rpc("begin_password_reset_grant", {
              p_token_hash: hash,
            })
          : { data: false, error: null };
        if (grantError || opened !== true) {
          // Drop only this browser's session. A replay must not sign anyone
          // in, and must not end the session from the first opening.
          await supabase.auth.signOut({ scope: "local" });
          return NextResponse.redirect(
            loginUrl(origin, flow, "error", EXPIRED_RESET_MESSAGE),
          );
        }
        const cookieStore = await cookies();
        cookieStore.set(
          RESET_GRANT_COOKIE,
          token,
          resetGrantCookieOptions(RESET_GRANT_MAX_AGE_SECONDS),
        );
      }
      return NextResponse.redirect(`${origin}${next}`);
    }
    return NextResponse.redirect(
      loginUrl(
        origin,
        flow,
        flow === "recovery" ? "error" : "notice",
        authErrorMessage(error, flow),
      ),
    );
  }

  // Supabase reports a failed or expired link in the query string.
  const failure = searchParams.get("error_code");
  return NextResponse.redirect(
    loginUrl(
      origin,
      flow,
      "error",
      authErrorMessage(
        {
          code: failure ?? undefined,
          message: searchParams.get("error_description") ?? undefined,
        },
        flow,
      ),
    ),
  );
}
