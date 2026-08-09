"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { AppSupabaseClient } from "@/server/supabase-client";

/**
 * A commander is "onboarded" once they have at least one budget bucket.
 * Un-onboarded users are routed into the first-run setup ("flight plan").
 */
async function hasCompletedSetup(
  supabase: AppSupabaseClient,
  userId: string,
): Promise<boolean> {
  const { data, error } = await supabase
    .from("budget_buckets")
    .select("id")
    .eq("user_id", userId)
    .limit(1);
  if (error) return false;
  return Boolean(data && data.length > 0);
}

export async function login(formData: FormData) {
  const email = formData.get("email") as string;
  const password = formData.get("password") as string;
  const requestedRedirect = formData.get("redirect") as string | null;

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error) {
    redirect(`/login?error=${encodeURIComponent(error.message)}`);
  }

  // Honor an explicit redirect (e.g. from a protected page they were sent
  // away from), otherwise route based on whether setup is complete.
  if (requestedRedirect) {
    redirect(requestedRedirect);
  }

  const userId = data.user?.id;
  if (
    userId &&
    !(await hasCompletedSetup(supabase as unknown as AppSupabaseClient, userId))
  ) {
    redirect("/setup");
  }

  redirect("/dashboard");
}

export async function signup(formData: FormData) {
  const email = formData.get("email") as string;
  const password = formData.get("password") as string;

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({ email, password });

  if (error) {
    redirect(`/login?error=${encodeURIComponent(error.message)}&mode=signup`);
  }

  // When email confirmation is enabled, signUp returns no session. Send the
  // commander back to sign in with a "check your email" notice.
  if (!data.session) {
    redirect(
      `/login?notice=${encodeURIComponent(
        "Account created. Confirm your email, then sign in to build your flight plan.",
      )}`,
    );
  }

  // Otherwise they're signed in immediately — start the first-run setup.
  redirect("/setup");
}

export async function logout() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
