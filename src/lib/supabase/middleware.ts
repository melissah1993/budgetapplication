import { createServerClient, type SetAllCookies } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { logWarning } from "@/lib/logger";
import type { Database } from "@/types/database";
import { sessionCookieOptions } from "./cookie-options";

export async function updateSession(request: NextRequest, csp: string) {
  // Next reads this request header and applies the nonce to its scripts.
  // The header map freezes after the first `NextResponse.next`, so a later
  // cookie refresh must not throw.
  const stamp = (required: boolean) => {
    try {
      request.headers.set("content-security-policy", csp);
    } catch (error) {
      if (required) throw error;
    }
  };
  stamp(true);
  let supabaseResponse = NextResponse.next({ request });

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  // If Supabase credentials aren't configured in this environment yet,
  // skip session handling instead of throwing and crashing the request.
  if (!supabaseUrl || !supabaseAnonKey) {
    logWarning("auth.session_skipped_missing_supabase_env");
    return { supabaseResponse, user: null };
  }

  const supabase = createServerClient<Database>(supabaseUrl, supabaseAnonKey, {
    cookieOptions: sessionCookieOptions(process.env),
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet: Parameters<SetAllCookies>[0]) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value),
        );
        stamp(false);
        supabaseResponse = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options),
        );
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  return { supabaseResponse, user };
}
