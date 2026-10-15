import { getUser } from "@/lib/supabase/get-user";
import { createClient } from "@/lib/supabase/server";
import { buildAccountsViewModel } from "@/features/accounts";
import { AccountsService } from "@/server/services/accounts-service";
import type { AppSupabaseClient } from "@/server/supabase-client";
import { AccountsView } from "@/components/accounts/accounts-view";

export default async function AccountsPage() {
  const user = await getUser();
  if (!user) {
    return null;
  }

  const supabase = (await createClient()) as unknown as AppSupabaseClient;
  const overview = await AccountsService.withSupabaseClient(supabase).overview(
    user.id,
  );

  return <AccountsView {...buildAccountsViewModel(overview)} />;
}
