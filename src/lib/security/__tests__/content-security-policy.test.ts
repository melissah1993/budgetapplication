import { describe, expect, it } from "vitest";
import {
  REFERRER_POLICY,
  STRICT_TRANSPORT_SECURITY,
  applySecurityHeaders,
  contentSecurityPolicy,
  randomNonce,
} from "@/lib/security/content-security-policy";

describe("contentSecurityPolicy", () => {
  it("blocks framing and keeps the script nonce", () => {
    const policy = contentSecurityPolicy({
      nonce: "abc123",
      supabaseUrl: "http://127.0.0.1:54321",
      development: false,
    });
    const script = policy
      .split("; ")
      .find((part) => part.startsWith("script-src"));
    expect(policy).toContain("frame-ancestors 'none'");
    expect(script).toBe("script-src 'self' 'nonce-abc123' 'strict-dynamic'");
    expect(policy).toContain("style-src 'self' 'unsafe-inline'");
    expect(policy).toContain("http://127.0.0.1:54321");
    expect(policy).toContain("ws://127.0.0.1:54321");
  });

  it("allows workers from this site only, for reading statement PDFs", () => {
    const policy = contentSecurityPolicy({
      nonce: "abc123",
      supabaseUrl: undefined,
      development: false,
    });
    expect(policy.split("; ")).toContain("worker-src 'self'");
  });

  it("allows eval only in development and a secure socket for hosted auth", () => {
    const policy = contentSecurityPolicy({
      nonce: randomNonce(),
      supabaseUrl: "https://example.supabase.co",
      development: true,
    });
    expect(policy).toContain("'unsafe-eval'");
    expect(policy).toContain("https://example.supabase.co");
    expect(policy).toContain("wss://example.supabase.co");
  });

  it("sets the security headers", () => {
    const headers = new Map<string, string>();
    applySecurityHeaders(
      { headers: { set: (name, value) => headers.set(name, value) } },
      "default-src 'self'",
    );
    expect(headers.get("Referrer-Policy")).toBe(REFERRER_POLICY);
    expect(headers.get("X-Frame-Options")).toBe("DENY");
    expect(headers.get("Content-Security-Policy")).toBe("default-src 'self'");
    expect(headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(headers.get("Strict-Transport-Security")).toBe(
      STRICT_TRANSPORT_SECURITY,
    );
    expect(headers.get("Permissions-Policy")).toContain("camera=()");
    expect(headers.get("Cross-Origin-Opener-Policy")).toBe("same-origin");
  });
});
