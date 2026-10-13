import { isoDateInTimeZone } from "@/lib/dates/time-zone";
import { SupabaseProfilesRepository } from "@/server/repositories/profiles-repository";
import type { AppSupabaseClient } from "@/server/supabase-client";

/**
 * Today's calendar date (YYYY-MM-DD) for the user, in their own timezone.
 * This is what decides which month's plan is current, so every read and write
 * of the plan must agree on it. `now` is passed in; nothing here reads the
 * clock.
 */
export async function resolveUserToday(
  client: AppSupabaseClient,
  userId: string,
  now: Date,
): Promise<string> {
  const { timeZone } = await new SupabaseProfilesRepository(client).getSettings(
    userId,
  );
  return isoDateInTimeZone(now, timeZone);
}
