import { describe, expect, it } from "vitest";
import { sessionCookieOptions } from "@/lib/supabase/cookie-options";

describe("sessionCookieOptions", () => {
  it("keeps the session away from page scripts", () => {
    expect(sessionCookieOptions({})).toMatchObject({
      httpOnly: true,
      sameSite: "lax",
      path: "/",
    });
  });

  it("is Secure on Vercel and not on a local http server", () => {
    expect(sessionCookieOptions({ VERCEL: "1" }).secure).toBe(true);
    expect(sessionCookieOptions({}).secure).toBe(false);
  });
});
