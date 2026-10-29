/**
 * Options for the Supabase session cookies. Only the server reads or writes
 * the session: no browser code talks to Supabase. So the cookies are
 * http-only, and a script that slipped past the content security policy
 * still could not read the session. They are Secure on Vercel, which serves
 * only HTTPS; a local `pnpm start` over http://localhost keeps working.
 */
export function sessionCookieOptions(env: {
  readonly [name: string]: string | undefined;
}) {
  return {
    httpOnly: true,
    secure: env.VERCEL === "1",
    sameSite: "lax" as const,
    path: "/",
  };
}
