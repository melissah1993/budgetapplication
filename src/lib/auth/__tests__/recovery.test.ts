import { describe, expect, it } from "vitest";
import { EXPIRED_RESET_MESSAGE, RESET_SENT_NOTICE } from "@/lib/auth/messages";
import {
  isPasswordUpdatePath,
  isRecentRecovery,
  parseNewPassword,
  parseResetEmail,
  passwordUpdateRedirect,
  RECOVERY_WINDOW_SECONDS,
  resetRequestRedirect,
  resetWasAccepted,
} from "@/lib/auth/recovery";

const EMAIL = "person@example.test";
const PASSWORD = "synthetic-password-1";

describe("reset requests", () => {
  it("uses the same notice when the address has no account", () => {
    const url = resetRequestRedirect({
      email: EMAIL,
      origin: "https://app.example.test",
      error: { code: "user_not_found", message: `User ${EMAIL} not found` },
    });

    expect(decodeURIComponent(url)).toContain(RESET_SENT_NOTICE);
    expect(url).not.toContain("error=");
    expect(decodeURIComponent(url)).not.toContain(EMAIL);
    expect(decodeURIComponent(url)).not.toContain("not found");
  });

  it("stays quiet for an uncoded not-found message", () => {
    expect(resetWasAccepted({ message: "User not found" })).toBe(true);
    expect(resetWasAccepted({ message: "Email address not found" })).toBe(true);
    expect(resetWasAccepted(null)).toBe(true);
  });

  it("still reports a real send failure", () => {
    expect(
      resetWasAccepted({
        code: "over_email_send_rate_limit",
        message: "User not found",
      }),
    ).toBe(false);

    const url = resetRequestRedirect({
      email: `  ${EMAIL}  `,
      origin: "https://app.example.test",
      error: {
        code: "over_email_send_rate_limit",
        message: "Email rate limit exceeded",
      },
    });
    const text = decodeURIComponent(url);
    expect(url).toContain("error=");
    expect(text).toContain("too many emails");
    expect(text).not.toContain(EMAIL);
  });

  // Supabase applies the one-minute cooldown only to addresses that have an
  // account, so its own message would reveal that one exists.
  it("uses the same notice for the per-address cooldown", () => {
    for (const error of [
      {
        code: "over_email_send_rate_limit",
        message:
          "For security purposes, you can only request this after 59 seconds.",
      },
      {
        message:
          "For security purposes, you can only request this after 42 seconds.",
      },
    ]) {
      const url = resetRequestRedirect({
        email: EMAIL,
        origin: "https://app.example.test",
        error,
      });
      expect(decodeURIComponent(url)).toContain(RESET_SENT_NOTICE);
      expect(url).not.toContain("error=");
    }
  });

  it("does not repeat an invalid address back", () => {
    const typed = "not-an-email";
    const url = resetRequestRedirect({
      email: typed,
      origin: "https://app.example.test",
      error: null,
    });
    expect(decodeURIComponent(url)).toContain("Enter a valid email address.");
    expect(decodeURIComponent(url)).not.toContain(typed);
    expect(parseResetEmail(typed)).toEqual({
      ok: false,
      message: "Enter a valid email address.",
    });
  });

  it("refuses to send when the app cannot tell which site to link back to", () => {
    const url = resetRequestRedirect({
      email: EMAIL,
      origin: null,
      error: null,
    });
    expect(decodeURIComponent(url)).toContain(
      "We couldn't reset your password. Please try again.",
    );
    expect(decodeURIComponent(url)).not.toContain(EMAIL);
  });
});

describe("new passwords", () => {
  it("accepts two matching passwords of at least 8 characters", () => {
    expect(parseNewPassword(PASSWORD, PASSWORD)).toEqual({
      ok: true,
      password: PASSWORD,
    });
  });

  it("rejects a mismatch without repeating either password", () => {
    const other = "synthetic-password-2";
    const url = passwordUpdateRedirect({
      password: PASSWORD,
      confirm: other,
      hasRecoverySession: true,
      updateError: null,
      onboarded: true,
    });
    const text = decodeURIComponent(url);
    expect(text).toContain("don't match");
    expect(text).not.toContain(PASSWORD);
    expect(text).not.toContain(other);
  });

  it("rejects a short password without repeating it", () => {
    const url = passwordUpdateRedirect({
      password: "short",
      confirm: "short",
      hasRecoverySession: true,
      updateError: null,
      onboarded: true,
    });
    const text = decodeURIComponent(url);
    expect(text).toContain("at least 8 characters");
    expect(text).not.toContain("short");
  });

  it("rejects a password that is longer than the auth provider allows", () => {
    const result = parseNewPassword("é".repeat(40), "é".repeat(40));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).toContain("72");
      expect(result.message).not.toContain("é");
    }
  });

  it("asks for a new link when the reset session is gone", () => {
    const url = passwordUpdateRedirect({
      password: PASSWORD,
      confirm: PASSWORD,
      hasRecoverySession: false,
      updateError: null,
      onboarded: true,
    });
    const text = decodeURIComponent(url);
    expect(text).toContain(EXPIRED_RESET_MESSAGE);
    expect(text).not.toContain(PASSWORD);
  });

  it("routes like sign-in after the password is saved", () => {
    expect(
      passwordUpdateRedirect({
        password: PASSWORD,
        confirm: PASSWORD,
        hasRecoverySession: true,
        updateError: null,
        onboarded: false,
      }),
    ).toBe("/setup");
    expect(
      passwordUpdateRedirect({
        password: PASSWORD,
        confirm: PASSWORD,
        hasRecoverySession: true,
        updateError: null,
        onboarded: true,
      }),
    ).toBe("/dashboard");
  });

  it("maps a reused password without echoing it", () => {
    const url = passwordUpdateRedirect({
      password: PASSWORD,
      confirm: PASSWORD,
      hasRecoverySession: true,
      updateError: { code: "same_password", message: PASSWORD },
      onboarded: true,
    });
    const text = decodeURIComponent(url);
    expect(text).toContain("different from your current one");
    expect(text).not.toContain(PASSWORD);
  });
});

describe("isRecentRecovery", () => {
  const NOW = 1_800_000_000;

  it("accepts a session opened from a reset link in the last 15 minutes", () => {
    expect(
      isRecentRecovery([{ method: "recovery", timestamp: NOW - 60 }], NOW),
    ).toBe(true);
    expect(
      isRecentRecovery(
        [{ method: "recovery", timestamp: NOW - RECOVERY_WINDOW_SECONDS + 1 }],
        NOW,
      ),
    ).toBe(true);
  });

  it("refuses a reset link opened 15 minutes ago or more", () => {
    expect(
      isRecentRecovery(
        [{ method: "recovery", timestamp: NOW - RECOVERY_WINDOW_SECONDS }],
        NOW,
      ),
    ).toBe(false);
  });

  it("refuses an ordinary sign-in", () => {
    expect(
      isRecentRecovery([{ method: "password", timestamp: NOW - 60 }], NOW),
    ).toBe(false);
    expect(isRecentRecovery(["recovery"], NOW)).toBe(false);
    expect(isRecentRecovery(undefined, NOW)).toBe(false);
  });

  it("refuses a timestamp from the future", () => {
    expect(
      isRecentRecovery([{ method: "recovery", timestamp: NOW + 60 }], NOW),
    ).toBe(false);
  });
});

describe("isPasswordUpdatePath", () => {
  it("recognizes only the reset page", () => {
    expect(isPasswordUpdatePath("/login/update-password")).toBe(true);
    expect(isPasswordUpdatePath("/login/update-password?x=1")).toBe(true);
    expect(isPasswordUpdatePath("/login")).toBe(false);
    expect(isPasswordUpdatePath("/login/update-password/extra")).toBe(false);
    expect(isPasswordUpdatePath("https://evil.example.test/")).toBe(false);
  });
});
