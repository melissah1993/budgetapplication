import type { SupabaseClient, User } from "@supabase/supabase-js";
import { isRecentRecovery } from "@/lib/auth/recovery";

/**
 * The signed-in user when this session came from a reset link opened within
 * the window, otherwise null. `getUser` asks Supabase, so a session ended
 * elsewhere does not count; the verified claims say how it signed in.
 */
export async function recoveryUser(
  supabase: Pick<SupabaseClient, "auth">,
  now: Date,
): Promise<User | null> {
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) return null;

  const { data, error: claimsError } = await supabase.auth.getClaims();
  if (claimsError || !data || data.claims.sub !== user.id) return null;

  return isRecentRecovery(data.claims.amr, Math.floor(now.getTime() / 1000))
    ? user
    : null;
}
