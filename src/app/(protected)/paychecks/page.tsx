import { getUser } from "@/lib/supabase/get-user";
import { createClient } from "@/lib/supabase/server";
import { buildPaychecksViewModel } from "@/features/paychecks";
import { PaySchedulesService } from "@/server/services/pay-schedules-service";
import { resolveUserToday } from "@/server/services/user-today";
import type { AppSupabaseClient } from "@/server/supabase-client";
import { PaychecksView } from "@/components/paychecks/paychecks-view";

export default async function PaychecksPage() {
  const user = await getUser();
  if (!user) {
    return null;
  }

  const supabase = (await createClient()) as unknown as AppSupabaseClient;
  const [schedules, today] = await Promise.all([
    PaySchedulesService.withSupabaseClient(supabase).list(user.id),
    resolveUserToday(supabase, user.id, new Date()),
  ]);

  return <PaychecksView {...buildPaychecksViewModel(schedules, today)} />;
}
