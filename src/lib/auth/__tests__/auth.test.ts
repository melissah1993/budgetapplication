import { describe, expect, it } from "vitest";
import { authErrorMessage } from "@/lib/auth/messages";
import { safeRedirectPath } from "@/lib/auth/safe-redirect";
import { resolveSiteOrigin } from "@/lib/auth/site-origin";

function headers(values: Record<string, string>) {
  return { get: (name: string) => values[name.toLowerCase()] ?? null };
}

describe("authErrorMessage", () => {
  it("turns the 59-second cooldown into a reassurance, not a failure", () => {
    const message = authErrorMessage(
      {
        code: "over_email_send_rate_limit",
        message:
          "For security purposes, you can only request this after 59 seconds.",
      },
      "signup",
    );

    expect(message).toContain("We just sent a confirmation email");
    expect(message).not.toMatch(/59|security purposes/);
  });

  it("handles a cooldown message that arrives without a code", () => {
    expect(
      authErrorMessage(
        {
          message:
            "For security purposes, you can only request this after 42 seconds.",
        },
        "signup",
      ),
    ).toContain("We just sent a confirmation email");
  });

  it("explains an hourly email limit differently from the short cooldown", () => {
    expect(
      authErrorMessage(
        {
          code: "over_email_send_rate_limit",
          message: "email rate limit exceeded",
        },
        "signup",
      ),
    ).toContain("too many emails");
  });

  it.each([
    ["email_not_confirmed", "Confirm your email first"],
    ["invalid_credentials", "don't match"],
    ["user_already_exists", "Sign in instead"],
    ["weak_password", "stronger password"],
    ["otp_expired", "expired"],
    ["bad_code_verifier", "If you just confirmed your email, sign in below"],
  ])("maps %s to plain language", (code, expected) => {
    expect(authErrorMessage({ code, message: "raw" }, "login")).toContain(
      expected,
    );
  });

  it("never shows an unknown raw message", () => {
    expect(
      authErrorMessage(
        { code: "something_new", message: "internal detail" },
        "signup",
      ),
    ).toBe("We couldn't create your account. Please try again.");
    expect(
      authErrorMessage(
        { code: "something_new", message: "internal detail" },
        "recovery",
      ),
    ).toBe("We couldn't reset your password. Please try again.");
  });

  it("describes a reset email cooldown without calling it a confirmation", () => {
    const message = authErrorMessage(
      {
        code: "over_email_send_rate_limit",
        message:
          "For security purposes, you can only request this after 59 seconds.",
      },
      "recovery",
    );
    expect(message).toContain("password reset email");
    expect(message).not.toContain("confirmation email");
    expect(message).not.toMatch(/59|security purposes/);
  });

  it("tells a person with an expired reset link to request another", () => {
    expect(authErrorMessage({ code: "otp_expired" }, "recovery")).toContain(
      "already used",
    );
    expect(
      authErrorMessage({ code: "bad_code_verifier" }, "recovery"),
    ).toContain("same browser");
    expect(authErrorMessage({ code: "same_password" }, "recovery")).toContain(
      "different from your current one",
    );
  });
});

describe("resolveSiteOrigin", () => {
  it("prefers the configured site URL", () => {
    expect(
      resolveSiteOrigin(
        headers({ origin: "https://preview.example.test" }),
        "https://app.example.test/some/path",
      ),
    ).toBe("https://app.example.test");
  });

  it("uses the request's origin when nothing is configured", () => {
    expect(
      resolveSiteOrigin(
        headers({ origin: "https://app.example.test" }),
        undefined,
      ),
    ).toBe("https://app.example.test");
  });

  it("falls back to the forwarded host behind a proxy", () => {
    expect(
      resolveSiteOrigin(
        headers({
          "x-forwarded-host": "app.example.test",
          "x-forwarded-proto": "https",
        }),
        "",
      ),
    ).toBe("https://app.example.test");
  });

  it("assumes http only for local hosts", () => {
    expect(
      resolveSiteOrigin(headers({ host: "localhost:3000" }), undefined),
    ).toBe("http://localhost:3000");
    expect(
      resolveSiteOrigin(headers({ host: "app.example.test" }), undefined),
    ).toBe("https://app.example.test");
  });

  it("ignores an unusable configured value", () => {
    expect(
      resolveSiteOrigin(
        headers({ origin: "https://app.example.test" }),
        "not a url",
      ),
    ).toBe("https://app.example.test");
  });

  it("returns null when there is nothing to go on", () => {
    expect(resolveSiteOrigin(headers({}), undefined)).toBeNull();
  });
});

describe("safeRedirectPath", () => {
  it.each([
    ["/goals", "/goals"],
    ["/budgets?tab=archived#top", "/budgets?tab=archived#top"],
    [" /setup ", "/setup"],
  ])("keeps the same-site path %j", (input, expected) => {
    expect(safeRedirectPath(input)).toBe(expected);
  });

  it.each([
    "https://evil.example.test/",
    "//evil.example.test",
    "/\\evil.example.test",
    "javascript:alert(1)",
    "goals",
    "",
    null,
    42,
  ])("rejects %j", (input) => {
    expect(safeRedirectPath(input)).toBeNull();
  });
});
