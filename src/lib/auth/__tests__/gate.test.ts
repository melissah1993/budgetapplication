import { describe, expect, it } from "vitest";
import { authRedirectTarget } from "@/lib/auth/gate";

describe("authRedirectTarget", () => {
  it("sends a signed-out person away from a protected page", () => {
    expect(authRedirectTarget("/dashboard", false)).toBe("/login");
    expect(authRedirectTarget("/settings/export", false)).toBe("/login");
  });

  it("sends a signed-in person away from the sign-in page only", () => {
    expect(authRedirectTarget("/login", true)).toBe("/dashboard");
    expect(authRedirectTarget("/login/update-password", true)).toBeNull();
    expect(authRedirectTarget("/login/update-password", false)).toBeNull();
  });

  it("leaves public pages alone", () => {
    expect(authRedirectTarget("/login", false)).toBeNull();
    expect(authRedirectTarget("/", true)).toBeNull();
    expect(authRedirectTarget("/auth/callback", true)).toBeNull();
  });
});
