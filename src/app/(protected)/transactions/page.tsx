import { LedgerView } from "@/components/transactions/ledger-view";
import { buildLedgerViewModel } from "@/features/transactions";
import { getUser } from "@/lib/supabase/get-user";
import { createClient } from "@/lib/supabase/server";
import { parseLedgerFilter } from "@/lib/validation/ledger";
import { LedgerService } from "@/server/services/ledger-service";
import type { AppSupabaseClient } from "@/server/supabase-client";

export default async function TransactionsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await getUser();
  if (!user) {
    return null;
  }

  const filter = parseLedgerFilter(await searchParams);
  const supabase = (await createClient()) as unknown as AppSupabaseClient;
  const data = await LedgerService.withSupabaseClient(supabase).view(
    user.id,
    filter,
  );

  return <LedgerView {...buildLedgerViewModel(data)} />;
}
