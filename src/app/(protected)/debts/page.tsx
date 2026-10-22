import { getUser } from "@/lib/supabase/get-user";
import { createClient } from "@/lib/supabase/server";
import { buildDebtsViewModel } from "@/features/debts";
import { SupabaseAccountsRepository } from "@/server/repositories/accounts-repository";
import { DebtsService } from "@/server/services/debts-service";
import { PromotionsService } from "@/server/services/promotions-service";
import { resolveUserToday } from "@/server/services/user-today";
import type { AppSupabaseClient } from "@/server/supabase-client";
import { DebtsView } from "@/components/debts/debts-view";

export default async function DebtsPage() {
  const user = await getUser();
  if (!user) return null;

  const supabase = (await createClient()) as unknown as AppSupabaseClient;
  const today = await resolveUserToday(supabase, user.id, new Date());
  const accounts = new SupabaseAccountsRepository(supabase);
  const [debts, accountRows, promotions] = await Promise.all([
    DebtsService.withSupabaseClient(supabase).list(user.id),
    accounts.listAccounts(user.id),
    PromotionsService.withSupabaseClient(supabase).list(user.id),
  ]);

  return (
    <DebtsView
      {...buildDebtsViewModel({
        debts,
        accounts: accountRows,
        promotions,
        today,
      })}
    />
  );
}
