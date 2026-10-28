import { NextResponse } from "next/server";
import { authErrorMessage, type AuthFlow } from "@/lib/auth/messages";
import { isPasswordUpdatePath } from "@/lib/auth/recovery";
import { safeRedirectPath } from "@/lib/auth/safe-redirect";
import { createClient } from "@/lib/supabase/server";

/**
 * Where email links land. Supabase burns its one-time token before redirecting
 * here, so the email link cannot be verified again. A password-reset link
 * starts a session that Supabase marks as a reset; the update page offers the
 * new-password form only to such a session.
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
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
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
