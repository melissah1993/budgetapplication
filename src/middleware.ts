import { NextResponse, type NextRequest } from "next/server";
import {
  applySecurityHeaders,
  contentSecurityPolicy,
  randomNonce,
} from "@/lib/security/content-security-policy";
import { updateSession } from "@/lib/supabase/middleware";

const protectedPrefixes = [
  "/dashboard",
  "/setup",
  "/transactions",
  "/paychecks",
  "/bills",
  "/debts",
  "/budgets",
  "/accounts",
  "/goals",
  "/imports",
  "/settings",
];

export async function middleware(request: NextRequest) {
  const csp = contentSecurityPolicy({
    nonce: randomNonce(),
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
    development: process.env.NODE_ENV !== "production",
  });
  const { supabaseResponse, user } = await updateSession(request, csp);
  const { pathname } = request.nextUrl;

  const isProtected = protectedPrefixes.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );

  if (isProtected && !user) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("redirect", pathname);
    const redirect = NextResponse.redirect(url);
    applySecurityHeaders(redirect, csp);
    return redirect;
  }

  if (pathname === "/login" && user) {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    const redirect = NextResponse.redirect(url);
    applySecurityHeaders(redirect, csp);
    return redirect;
  }

  applySecurityHeaders(supabaseResponse, csp);
  return supabaseResponse;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
