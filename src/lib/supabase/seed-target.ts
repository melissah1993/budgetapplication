/**
 * Where a script that writes with the service-role key may write: local
 * Supabase, or the one staging project named in `STAGING_PROJECT_REF`.
 * Never production, whatever `.env.local` holds (privacy-architecture.md G12;
 * local-development.md "Environments").
 *
 * Messages name the rule, never the URL or a key.
 */

const LOCAL_HOSTS = new Set([
  "127.0.0.1",
  "localhost",
  "[::1]",
  "host.docker.internal",
]);

const HOSTED = /^([a-z0-9]{20})\.supabase\.co$/;

export type SeedTarget =
  { ok: true; kind: "local" | "staging" } | { ok: false; reason: string };

export function seedTarget(
  supabaseUrl: string,
  stagingProjectRef: string | undefined,
): SeedTarget {
  let host: string;
  try {
    host = new URL(supabaseUrl).hostname;
  } catch {
    return { ok: false, reason: "The Supabase URL can't be read." };
  }
  if (LOCAL_HOSTS.has(host)) return { ok: true, kind: "local" };

  const hosted = HOSTED.exec(host);
  const staging = stagingProjectRef?.trim() ?? "";
  if (hosted && staging !== "" && hosted[1] === staging) {
    return { ok: true, kind: "staging" };
  }
  return {
    ok: false,
    reason:
      "Seeding writes only to local Supabase or the staging project named in STAGING_PROJECT_REF, never production.",
  };
}
