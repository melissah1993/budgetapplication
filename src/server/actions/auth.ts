"use server";

import { headers, cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  authErrorMessage,
  PASSWORD_SAVED_NOTICE,
  type AuthErrorLike,
} from "@/lib/auth/messages";
import {
  PASSWORD_UPDATE_PATH,
  parseNewPassword,
  parseResetEmail,
  passwordUpdateRedirect,
  resetRequestRedirect,
} from "@/lib/auth/recovery";
import {
  RESET_GRANT_COOKIE,
  resetGrantCookieOptions,
  resetGrantHash,
} from "@/lib/auth/reset-grant";
import { safeRedirectPath } from "@/lib/auth/safe-redirect";
import { resolveSiteOrigin } from "@/lib/auth/site-origin";
import { createClient } from "@/lib/supabase/server";
import type { AppSupabaseClient } from "@/server/supabase-client";

/**
 * A user is "onboarded" once they've completed the first-run setup, which
 * stamps `profiles.onboarded_at`. (A signup trigger seeds default buckets, so
 * bucket presence alone can't signal completion.)
 */
async function hasCompletedSetup(
  supabase: AppSupabaseClient,
  userId: string,
): Promise<boolean> {
  const { data, error } = await supabase
    .from("profiles")
    .select("onboarded_at")
    .eq("id", userId)
    .maybeSingle();
  if (error) return false;
  return Boolean(data?.onboarded_at);
}

export async function login(formData: FormData) {
  const email = formData.get("email") as string;
  const password = formData.get("password") as string;
  // Only a path on this site: an absolute URL here would be an open redirect.
  const requestedRedirect = safeRedirectPath(formData.get("redirect"));

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error) {
    redirect(
      `/login?error=${encodeURIComponent(authErrorMessage(error, "login"))}`,
    );
  }

  // Honor an explicit redirect (e.g. from a protected page they were sent
  // away from), otherwise route based on whether setup is complete.
  if (requestedRedirect) {
    redirect(requestedRedirect);
  }

  const userId = data.user?.id;
  const onboarded = userId
    ? await hasCompletedSetup(supabase as unknown as AppSupabaseClient, userId)
    : false;
  if (userId && !onboarded) {
    redirect("/setup");
  }

  redirect("/dashboard");
}

export async function signup(formData: FormData) {
  const email = formData.get("email") as string;
  const password = formData.get("password") as string;

  // The confirmation email links back to the deployment the person signed up
  // on. Without this Supabase uses its project-wide "Site URL", which can be a
  // different (or protected) deployment.
  const origin = resolveSiteOrigin(
    await headers(),
    process.env.NEXT_PUBLIC_SITE_URL,
  );

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: origin
      ? { emailRedirectTo: `${origin}/auth/callback?next=/setup` }
      : undefined,
  });

  if (error) {
    redirect(
      `/login?error=${encodeURIComponent(authErrorMessage(error, "signup"))}&mode=signup`,
    );
  }

  // When email confirmation is enabled, signUp returns no session.
  if (!data.session) {
    redirect(
      `/login?notice=${encodeURIComponent(
        "Account created. We sent a confirmation link to your email. It can take a minute; check your spam folder too. Open the link to start setting up your plan.",
      )}`,
    );
  }

  // Otherwise they're signed in immediately — start the first-run setup.
  redirect("/setup");
}

export async function requestPasswordReset(formData: FormData) {
  const email = formData.get("email");
  const parsed = parseResetEmail(email);
  const origin = resolveSiteOrigin(
    await headers(),
    process.env.NEXT_PUBLIC_SITE_URL,
  );

  // Missing accounts get the same notice as real ones. Do not log the address.
  let error: AuthErrorLike | null = null;
  if (parsed.ok && origin) {
    const supabase = await createClient();
    const result = await supabase.auth.resetPasswordForEmail(parsed.email, {
      redirectTo: `${origin}/auth/callback?next=${PASSWORD_UPDATE_PATH}`,
    });
    error = result.error;
  }

  redirect(resetRequestRedirect({ email, origin, error }));
}

export async function updatePassword(formData: FormData) {
  const password = formData.get("password");
  const confirm = formData.get("confirm");
  const parsed = parseNewPassword(password, confirm);

  if (!parsed.ok) {
    redirect(
      passwordUpdateRedirect({
        password,
        confirm,
        hasSession: false,
        hasGrant: false,
        updateError: null,
        onboarded: false,
      }),
    );
  }

  const supabase = (await createClient()) as unknown as AppSupabaseClient;
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const cookieStore = await cookies();
  const grantHash = resetGrantHash(cookieStore.get(RESET_GRANT_COOKIE)?.value);

  if (!user || !grantHash) {
    cookieStore.set(RESET_GRANT_COOKIE, "", resetGrantCookieOptions(0));
    redirect(
      passwordUpdateRedirect({
        password,
        confirm,
        hasSession: Boolean(user),
        hasGrant: false,
        updateError: null,
        onboarded: false,
      }),
    );
  }

  const { data: consumed, error: consumeError } = await supabase.rpc(
    "consume_password_reset_grant",
    { p_token_hash: grantHash },
  );
  if (consumeError || consumed !== true) {
    cookieStore.set(RESET_GRANT_COOKIE, "", resetGrantCookieOptions(0));
    redirect(
      passwordUpdateRedirect({
        password,
        confirm,
        hasSession: true,
        hasGrant: false,
        updateError: null,
        onboarded: false,
      }),
    );
  }

  const { error } = await supabase.auth.updateUser({
    password: parsed.password,
  });
  if (error) {
    const { data: restored } = await supabase.rpc(
      "release_password_reset_grant",
      { p_token_hash: grantHash },
    );
    if (restored !== true) {
      cookieStore.set(RESET_GRANT_COOKIE, "", resetGrantCookieOptions(0));
    }
    redirect(
      passwordUpdateRedirect({
        password,
        confirm,
        hasSession: true,
        hasGrant: restored === true,
        updateError: error,
        onboarded: false,
      }),
    );
  }

  cookieStore.set(RESET_GRANT_COOKIE, "", resetGrantCookieOptions(0));
  const onboarded = await hasCompletedSetup(supabase, user.id);
  // The recovery session came from the link. End it everywhere, then sign in
  // with the password that was just saved so the link's session is gone.
  await supabase.auth.signOut({ scope: "global" });
  if (!user.email) {
    redirect(`/login?notice=${encodeURIComponent(PASSWORD_SAVED_NOTICE)}`);
  }
  const { error: signInError } = await supabase.auth.signInWithPassword({
    email: user.email,
    password: parsed.password,
  });
  if (signInError) {
    redirect(`/login?notice=${encodeURIComponent(PASSWORD_SAVED_NOTICE)}`);
  }
  redirect(onboarded ? "/dashboard" : "/setup");
}

export async function logout() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
