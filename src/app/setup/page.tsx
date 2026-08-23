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

  // Commanders who already completed onboarding skip to the dashboard.
  const supabase = (await createClient()) as unknown as AppSupabaseClient;
  const { data: profile } = await supabase
    .from("profiles")
    .select("onboarded_at")
    .eq("id", user.id)
    .maybeSingle();

  if (profile?.onboarded_at) {
    redirect("/dashboard");
  }

  // "Today" comes from the server so the wizard's trajectory preview matches
  // what the dashboard computes after launch.
  return <SetupWizard asOfDate={new Date().toISOString().slice(0, 10)} />;
}
