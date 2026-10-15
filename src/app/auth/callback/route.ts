import { NextResponse } from "next/server";
import { authErrorMessage } from "@/lib/auth/messages";
import { safeRedirectPath } from "@/lib/auth/safe-redirect";
import { createClient } from "@/lib/supabase/server";

/**
 * Where email confirmation links land. Supabase confirms the address before
 * redirecting here, so even when the automatic sign-in below fails (most often
 * because the link was opened in a different browser), the account is ready
 * and the person only needs to sign in.
 */
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = safeRedirectPath(searchParams.get("next")) ?? "/dashboard";

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(`${origin}${next}`);
    }
    return NextResponse.redirect(
      `${origin}/login?notice=${encodeURIComponent(authErrorMessage(error, "callback"))}`,
    );
  }

  // Supabase reports a failed or expired link in the query string.
  const failure = searchParams.get("error_code");
  return NextResponse.redirect(
    `${origin}/login?error=${encodeURIComponent(
      authErrorMessage(
        {
          code: failure ?? undefined,
          message: searchParams.get("error_description") ?? undefined,
        },
        "callback",
      ),
    )}`,
  );
}
