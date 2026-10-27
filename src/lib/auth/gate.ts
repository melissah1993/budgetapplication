/**
 * Where middleware should send someone before the page renders.
 *
 * `/login` itself sends a signed-in person to the dashboard. The password
 * reset page lives at `/login/update-password` and must stay reachable after
 * the email link signs them in, so this check is the exact path only.
 */
const PROTECTED_PREFIXES = [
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
] as const;

export function authRedirectTarget(
  pathname: string,
  signedIn: boolean,
): "/login" | "/dashboard" | null {
  const isProtected = PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
  if (isProtected && !signedIn) return "/login";
  if (pathname === "/login" && signedIn) return "/dashboard";
  return null;
}
