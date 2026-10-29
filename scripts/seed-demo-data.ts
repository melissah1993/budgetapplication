import { createClient } from "@supabase/supabase-js";
import { seedTarget } from "../src/lib/supabase/seed-target";
import type { Database } from "../src/types/database";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const demoUserId = process.env.DEMO_USER_ID;

if (!url || !serviceRoleKey || !demoUserId) {
  console.error(
    "Set NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, and DEMO_USER_ID before running seed:demo.",
  );
  process.exit(1);
}

// Synthetic data goes to local Supabase or staging, never production.
const target = seedTarget(url, process.env.STAGING_PROJECT_REF);
if (!target.ok) {
  console.error(target.reason);
  process.exit(1);
}

const userId: string = demoUserId;

const supabase = createClient<Database>(url, serviceRoleKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function seedDemoData() {
  const checking = await supabase
    .from("financial_accounts")
    .insert({
      user_id: userId,
      name: "Synthetic Checking",
      account_type: "checking",
      masked_identifier: "1234",
      current_balance_cents: 250_000,
    })
    .select("id")
    .single();

  if (checking.error) throw checking.error;

  await supabase.from("financial_accounts").insert({
    user_id: userId,
    name: "Synthetic Emergency Savings",
    account_type: "savings",
    masked_identifier: "5678",
    current_balance_cents: 100_000,
    is_emergency_savings: true,
  });

  await supabase.from("recurring_bills").insert({
    user_id: userId,
    name: "Synthetic Rent",
    amount_cents: 120_000,
    due_day_of_month: 1,
    is_committed: true,
  });

  await supabase.from("transactions").insert([
    {
      user_id: userId,
      account_id: checking.data.id,
      transaction_type: "income",
      amount_cents: 200_000,
      occurred_at: "2026-08-01T12:00:00.000Z",
      description: "Synthetic paycheck",
    },
    {
      user_id: userId,
      account_id: checking.data.id,
      transaction_type: "purchase",
      amount_cents: 45_00,
      occurred_at: "2026-08-02T12:00:00.000Z",
      description: "Synthetic groceries",
    },
  ]);

  console.info("Synthetic demo data seeded for user", userId);
}

seedDemoData().catch((error) => {
  console.error(error);
  process.exit(1);
});
