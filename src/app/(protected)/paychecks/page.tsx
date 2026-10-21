import { getUser } from "@/lib/supabase/get-user";
import { createClient } from "@/lib/supabase/server";
import {
  buildPaychecksViewModel,
  paycheckRecordWindow,
} from "@/features/paychecks";
import { SupabaseBillsRepository } from "@/server/repositories/bills-repository";
import { SupabasePaychecksRepository } from "@/server/repositories/paychecks-repository";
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
  const today = await resolveUserToday(supabase, user.id, new Date());
  const window = paycheckRecordWindow(today);
  const [schedules, paychecks, bills] = await Promise.all([
    PaySchedulesService.withSupabaseClient(supabase).list(user.id),
    new SupabasePaychecksRepository(supabase).listPaychecks(
      user.id,
      window.from,
      window.to,
    ),
    new SupabaseBillsRepository(supabase).listBills(user.id),
  ]);

  return (
    <PaychecksView
      {...buildPaychecksViewModel(schedules, today, paychecks, bills)}
    />
  );
}
