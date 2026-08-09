import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";

/**
 * Shared client type for repositories/services.
 * Call sites that use `@supabase/ssr` createClient should cast once:
 * `as unknown as AppSupabaseClient`.
 */
export type AppSupabaseClient = SupabaseClient<Database>;
