import { getUser } from "@/lib/supabase/get-user";
import { createClient } from "@/lib/supabase/server";
import { addDays, formatUtcDate, parseUtcDate } from "@/lib/dates/utc";
import { buildBillsViewModel } from "@/features/bills";
import { SupabasePaychecksRepository } from "@/server/repositories/paychecks-repository";
import { BillsService } from "@/server/services/bills-service";
import { resolveUserToday } from "@/server/services/user-today";
import type { AppSupabaseClient } from "@/server/supabase-client";
import { BillsView } from "@/components/bills/bills-view";

const shift = (date: string, days: number) =>
  formatUtcDate(addDays(parseUtcDate(date), days));

export default async function BillsPage() {
  const user = await getUser();
  if (!user) {
    return null;
  }

  const supabase = (await createClient()) as unknown as AppSupabaseClient;
  const today = await resolveUserToday(supabase, user.id, new Date());
  const [overview, paychecks] = await Promise.all([
    BillsService.withSupabaseClient(supabase).overview(user.id),
    // Received or skipped paydays can only be recorded within weeks of today.
    new SupabasePaychecksRepository(supabase).listPaychecks(
      user.id,
      shift(today, -70),
      shift(today, 14),
    ),
  ]);

  return (
    <BillsView {...buildBillsViewModel({ ...overview, paychecks }, today)} />
  );
}
