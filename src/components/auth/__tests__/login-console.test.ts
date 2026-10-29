import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LoginConsole } from "@/components/auth/login-console";
import { EXPIRED_RESET_MESSAGE } from "@/lib/auth/messages";

function render(
  mode: "signin" | "signup" | "reset" | "update",
  linkExpired = false,
) {
  return renderToStaticMarkup(
    createElement(LoginConsole, {
      mode,
      colorMode: "dark",
      linkExpired,
    }),
  );
}

describe("LoginConsole", () => {
  it("offers a password reset from sign in only", () => {
    const html = render("signin");
    expect(html).toContain("Forgot your password?");
    expect(html).toContain('href="/login?mode=reset"');
    expect(html).toContain("Sign in");
    expect(html).not.toContain("Send reset link");

    const signup = render("signup");
    expect(signup).not.toContain("Forgot your password?");
    expect(signup).toContain("Create account");
    expect(signup).toContain(">Password<");
  });

  it("asks only for an email to send a reset link", () => {
    const html = render("reset");
    expect(html).toContain("Reset your password");
    expect(html).toContain("Send reset link");
    expect(html).toContain('type="email"');
    expect(html).toContain("If an account exists");
    expect(html).not.toContain('name="password"');
    expect(html).not.toContain("Forgot your password?");
    expect(html).toContain("Back to sign in");
  });

  it("asks for the new password twice when the link is still active", () => {
    const html = render("update");
    expect(html).toContain("New password");
    expect(html).toContain("Confirm password");
    expect(html).toContain("Save new password");
    expect(html).toContain('name="confirm"');
    expect(html).not.toContain('type="email"');
    expect(html).toContain("Go to the dashboard");
  });

  it("explains an expired reset link without a password form", () => {
    const html = render("update", true);
    expect(html).toContain("This link no longer works");
    expect(html).toContain(EXPIRED_RESET_MESSAGE);
    expect(html).toContain('href="/login?mode=reset"');
    expect(html).toContain("Request a new link");
    expect(html).not.toContain("Save new password");
    expect(html).not.toContain('name="password"');
  });
});
