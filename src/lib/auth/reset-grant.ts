import { createHash, randomBytes } from "node:crypto";

/** Cookie set when a reset link is opened. The database stores only its hash. */
export const RESET_GRANT_COOKIE = "mc-reset-grant";

/** How long that opening can still save a password. */
export const RESET_GRANT_MAX_AGE_SECONDS = 15 * 60;

export function resetGrantCookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge,
  };
}

export function newResetGrantToken(): string {
  return randomBytes(32).toString("hex");
}

/**
 * SHA-256 of a grant cookie, or null when the value is not one this app
 * issued. The hash is what gets stored; the cookie itself never does.
 */
export function resetGrantHash(token: string | undefined): string | null {
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return null;
  return createHash("sha256").update(token).digest("hex");
}
