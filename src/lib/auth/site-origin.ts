/**
 * The origin (scheme + host) emails should link back to.
 *
 * Without this, Supabase sends confirmation links to the project's configured
 * "Site URL", which may be a different deployment from the one the person
 * signed up on. `NEXT_PUBLIC_SITE_URL`, when set, wins so every environment
 * can pin its own; otherwise the request's own host is used.
 *
 * Supabase only honors a redirect that matches its "Redirect URLs" allow-list,
 * so each deployment's origin must be listed there too.
 */
export function resolveSiteOrigin(
  headers: { get(name: string): string | null },
  configuredSiteUrl: string | undefined,
): string | null {
  const configured = configuredSiteUrl?.trim();
  if (configured) {
    try {
      return new URL(configured).origin;
    } catch {
      // Fall through to the request's host.
    }
  }

  const origin = headers.get("origin");
  if (origin && origin !== "null") {
    try {
      return new URL(origin).origin;
    } catch {
      // Fall through.
    }
  }

  const host = headers.get("x-forwarded-host") ?? headers.get("host");
  if (!host) return null;
  const forwardedProto = headers.get("x-forwarded-proto")?.split(",")[0];
  const isLocal = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host);
  const proto = forwardedProto?.trim() || (isLocal ? "http" : "https");
  try {
    return new URL(`${proto}://${host.split(",")[0]!.trim()}`).origin;
  } catch {
    return null;
  }
}
