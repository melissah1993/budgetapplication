/**
 * A redirect target that stays on this site, or null.
 *
 * Accepts only a same-site path ("/goals?x=1"). Rejects absolute URLs,
 * protocol-relative "//host" and "/\host" forms, and anything else that a
 * browser could resolve to another origin.
 */
export function safeRedirectPath(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const path = value.trim();
  if (!path.startsWith("/")) return null;
  if (path.startsWith("//") || path.startsWith("/\\")) return null;
  try {
    // Resolve against a placeholder origin: a same-site path keeps it.
    const resolved = new URL(path, "https://same-site.invalid");
    if (resolved.origin !== "https://same-site.invalid") return null;
    return `${resolved.pathname}${resolved.search}${resolved.hash}`;
  } catch {
    return null;
  }
}
