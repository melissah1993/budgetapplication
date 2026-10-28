import { z } from "@/lib/validation/zod";
import {
  authErrorMessage,
  EXPIRED_RESET_MESSAGE,
  isShortEmailCooldown,
  RESET_SENT_NOTICE,
  type AuthErrorLike,
} from "@/lib/auth/messages";
import { safeRedirectPath } from "@/lib/auth/safe-redirect";

/** Where a reset email returns after `/auth/callback` exchanges its code. */
export const PASSWORD_UPDATE_PATH = "/login/update-password";

/** How long after a reset link is opened the new password can be saved. */
export const RECOVERY_WINDOW_SECONDS = 15 * 60;

const PASSWORD_MISMATCH =
  "Those passwords don't match. Type the same password in both fields.";

const emailSchema = z
  .string()
  .trim()
  .email("Enter a valid email address.")
  .max(320, "Enter a valid email address.");

const passwordSchema = z
  .string()
  .min(8, "Choose a stronger password: at least 8 characters.")
  .max(72, "Choose a password of at most 72 characters.");

export function isPasswordUpdatePath(value: unknown): boolean {
  const path = safeRedirectPath(value);
  if (!path) return false;
  try {
    return (
      new URL(path, "https://same-site.invalid").pathname ===
      PASSWORD_UPDATE_PATH
    );
  } catch {
    return false;
  }
}

/**
 * Whether a session's sign-in methods (the `amr` claim) include a reset link
 * opened within the window. Saving the password replaces that session with a
 * normal sign-in, so an ordinary session never gets the form.
 */
export function isRecentRecovery(amr: unknown, nowSeconds: number): boolean {
  if (!Array.isArray(amr)) return false;
  return amr.some((entry: unknown) => {
    if (typeof entry !== "object" || entry === null) return false;
    const { method, timestamp } = entry as {
      method?: unknown;
      timestamp?: unknown;
    };
    return (
      method === "recovery" &&
      typeof timestamp === "number" &&
      timestamp <= nowSeconds &&
      nowSeconds - timestamp < RECOVERY_WINDOW_SECONDS
    );
  });
}

/**
 * A missing account is not an error we can show. Supabase sometimes reports
 * it, and sometimes stays quiet; either way the person sees the same notice.
 * The per-address cooldown gets that notice too: Supabase applies it only to
 * addresses that have an account, so a different message would reveal one.
 */
export function resetWasAccepted(error: AuthErrorLike | null): boolean {
  if (!error) return true;
  if (error.code === "user_not_found") return true;
  if (isShortEmailCooldown(error)) return true;
  if (error.code) return false;
  const message = error.message?.toLowerCase() ?? "";
  if (!message) return false;
  return (
    message.includes("user not found") ||
    message.includes("email address not found")
  );
}

export function parseResetEmail(
  value: unknown,
): { ok: true; email: string } | { ok: false; message: string } {
  if (typeof value !== "string") {
    return { ok: false, message: "Enter a valid email address." };
  }
  const parsed = emailSchema.safeParse(value);
  if (!parsed.success) {
    return { ok: false, message: "Enter a valid email address." };
  }
  return { ok: true, email: parsed.data };
}

export function parseNewPassword(
  password: unknown,
  confirm: unknown,
): { ok: true; password: string } | { ok: false; message: string } {
  if (typeof password !== "string" || typeof confirm !== "string") {
    return {
      ok: false,
      message: "Choose a stronger password: at least 8 characters.",
    };
  }
  const parsed = passwordSchema.safeParse(password);
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ??
        "Choose a stronger password: at least 8 characters.",
    };
  }
  if (new TextEncoder().encode(parsed.data).length > 72) {
    return {
      ok: false,
      message: "Choose a password of at most 72 characters.",
    };
  }
  if (parsed.data !== confirm) {
    return { ok: false, message: PASSWORD_MISMATCH };
  }
  return { ok: true, password: parsed.data };
}

/** The sign-in URL a reset request should return to. Never includes the email. */
export function resetRequestRedirect(input: {
  email: unknown;
  origin: string | null;
  error: AuthErrorLike | null;
}): string {
  const parsed = parseResetEmail(input.email);
  if (!parsed.ok) {
    return `/login?mode=reset&error=${encodeURIComponent(parsed.message)}`;
  }
  if (!input.origin) {
    return `/login?mode=reset&error=${encodeURIComponent(
      authErrorMessage({}, "recovery"),
    )}`;
  }
  if (input.error && !resetWasAccepted(input.error)) {
    return `/login?mode=reset&error=${encodeURIComponent(
      authErrorMessage(input.error, "recovery"),
    )}`;
  }
  return `/login?mode=reset&notice=${encodeURIComponent(RESET_SENT_NOTICE)}`;
}

/**
 * Where saving a new password goes. The password itself is never placed on
 * the URL; a failed check becomes an error message only.
 */
export function passwordUpdateRedirect(input: {
  password: unknown;
  confirm: unknown;
  /** False once the reset link's session is gone, replaced, or too old. */
  hasRecoverySession: boolean;
  updateError: AuthErrorLike | null;
  onboarded: boolean;
}): string {
  const parsed = parseNewPassword(input.password, input.confirm);
  if (!parsed.ok) {
    return `/login/update-password?error=${encodeURIComponent(parsed.message)}`;
  }
  if (!input.hasRecoverySession) {
    return `/login/update-password?error=${encodeURIComponent(EXPIRED_RESET_MESSAGE)}`;
  }
  if (input.updateError) {
    return `/login/update-password?error=${encodeURIComponent(
      authErrorMessage(input.updateError, "recovery"),
    )}`;
  }
  return input.onboarded ? "/dashboard" : "/setup";
}
