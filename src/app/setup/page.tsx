import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getUser } from "@/lib/supabase/get-user";
import { createClient } from "@/lib/supabase/server";
import type { AppSupabaseClient } from "@/server/supabase-client";
import { SetupWizard } from "@/components/setup/setup-wizard";

export const metadata: Metadata = {
  title: "Financial Setup | Mission Control",
  description: "Build your financial flight plan.",
};

export default async function SetupPage() {
  const user = await getUser();
  if (!user) {
    redirect("/login?redirect=/setup");
  }

  // Commanders who already have a flight plan skip straight to the dashboard.
  const supabase = (await createClient()) as unknown as AppSupabaseClient;
  const { data: existing } = await supabase
    .from("budget_buckets")
    .select("id")
    .eq("user_id", user.id)
    .limit(1);

  if (existing && existing.length > 0) {
    redirect("/dashboard");
  }

  return <SetupWizard />;
}
