import { logWarning } from "@/lib/logger";
import { createClient } from "@/lib/supabase/server";
import type { AppSupabaseClient } from "@/server/supabase-client";

export type RateLimitKind = "write" | "error_report";

/** What a write action returns once the user is over the limit. */
export const TOO_MANY_CHANGES = {
  ok: false,
  error: "Too many changes. Wait a minute and try again.",
} as const;

/**
 * Counts one request against the signed-in user's limit (rules.md Security
 * #21) and returns whether it may go ahead. The count is in Postgres, so
 * every server instance shares it. If the count cannot be read, the request
 * goes ahead: an outage of the limit must not stop the user saving.
 */
export async function withinRateLimit(kind: RateLimitKind): Promise<boolean> {
  try {
    const supabase = (await createClient()) as unknown as AppSupabaseClient;
    const { data, error } = await supabase.rpc("consume_rate_limit", {
      p_kind: kind,
    });
    if (error) {
      logWarning("rate_limit.unavailable", { kind });
      return true;
    }
    if (data === false) logWarning("rate_limit.refused", { kind });
    return data !== false;
  } catch {
    logWarning("rate_limit.unavailable", { kind });
    return true;
  }
}
