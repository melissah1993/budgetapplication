import { getUser } from "@/lib/supabase/get-user";
import { createClient } from "@/lib/supabase/server";
import { buildBillsViewModel } from "@/features/bills";
import { BillsService } from "@/server/services/bills-service";
import { resolveUserToday } from "@/server/services/user-today";
import type { AppSupabaseClient } from "@/server/supabase-client";
import { BillsView } from "@/components/bills/bills-view";

export default async function BillsPage() {
  const user = await getUser();
  if (!user) {
    return null;
  }

  const supabase = (await createClient()) as unknown as AppSupabaseClient;
  const [overview, today] = await Promise.all([
    BillsService.withSupabaseClient(supabase).overview(user.id),
    resolveUserToday(supabase, user.id, new Date()),
  ]);

  return <BillsView {...buildBillsViewModel(overview, today)} />;
}
