/**
 * Plain-language messages for Supabase Auth errors. The raw messages are
 * written for developers ("For security purposes, you can only request this
 * after 59 seconds.") and some read as failures when nothing went wrong.
 */

/** The parts of a Supabase `AuthError` this mapping looks at. */
export interface AuthErrorLike {
  code?: string;
  message?: string;
}

export type AuthFlow = "signup" | "login" | "callback" | "recovery";

/**
 * Shown whether or not the address has an account. The reset form must not
 * say which of those happened.
 */
export const RESET_SENT_NOTICE =
  "If an account exists for that email, we sent a link to choose a new password. It can take a minute; check your spam folder too.";

export const EXPIRED_RESET_MESSAGE =
  "This reset link was already used or has expired. Request a new one from the sign-in page.";

export const PASSWORD_SAVED_NOTICE =
  "Your password was saved. Sign in with the new one.";

const GENERIC: Record<AuthFlow, string> = {
  signup: "We couldn't create your account. Please try again.",
  login: "We couldn't sign you in. Please try again.",
  callback:
    "We couldn't finish signing you in from that link. If you just confirmed your email, sign in below.",
  recovery: "We couldn't reset your password. Please try again.",
};

const CONFIRMATION_COOLDOWN =
  "We just sent a confirmation email to this address. Check your inbox and spam folder. If it hasn't arrived, try again in a minute.";

const RESET_COOLDOWN =
  "We just sent a password reset email to this address. Check your inbox and spam folder. If it hasn't arrived, try again in a minute.";

function shortCooldown(flow: AuthFlow): string {
  return flow === "recovery" ? RESET_COOLDOWN : CONFIRMATION_COOLDOWN;
}

/** Returns the number of seconds in a "try again after N seconds" message. */
function waitSeconds(message: string | undefined): number | null {
  const match = message?.match(/after (\d+) seconds?/i);
  return match ? Number(match[1]) : null;
}

/**
 * Supabase's per-address cooldown: a second email to one address within a
 * minute. The first email has already gone out.
 */
export function isShortEmailCooldown(error: AuthErrorLike): boolean {
  const seconds = waitSeconds(error.message);
  return (
    (error.code === "over_email_send_rate_limit" || !error.code) &&
    seconds !== null &&
    seconds < 120
  );
}

/** A message safe and useful to show for a failed auth request. */
export function authErrorMessage(error: AuthErrorLike, flow: AuthFlow): string {
  switch (error.code) {
    case "over_email_send_rate_limit":
      return isShortEmailCooldown(error)
        ? shortCooldown(flow)
        : "We've sent too many emails to this address for now. Check your inbox and spam folder for the link, or try again later.";
    case "over_request_rate_limit":
      return "Too many attempts in a short time. Wait a minute, then try again.";
    case "email_not_confirmed":
      return "Confirm your email first: open the link we sent you, then sign in.";
    case "invalid_credentials":
      return "That email and password don't match. Check them and try again.";
    case "user_already_exists":
    case "email_exists":
      return "An account with this email already exists. Sign in instead.";
    case "weak_password":
      return "Choose a stronger password: at least 8 characters.";
    case "same_password":
      return "Choose a password that's different from your current one.";
    case "email_address_invalid":
      return "Enter a valid email address.";
    case "signup_disabled":
      return "New accounts can't be created right now.";
    case "otp_expired":
    case "flow_state_expired":
      return flow === "recovery"
        ? EXPIRED_RESET_MESSAGE
        : "That link has expired. Sign in, or sign up again to get a new one.";
    case "flow_state_not_found":
    case "bad_code_verifier":
      // Opened in a different browser from the one that requested the link.
      // For sign-up the address is already confirmed; for a reset, it is not.
      return flow === "recovery"
        ? "Open the reset link in the same browser you used to request it, or request a new one."
        : GENERIC.callback;
  }

  // Older servers send the cooldown without a code.
  if (waitSeconds(error.message) !== null) {
    return shortCooldown(flow);
  }

  return GENERIC[flow];
}
