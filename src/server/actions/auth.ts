"use server";

import { headers } from "next/headers";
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
import { recoveryUser } from "@/lib/auth/recovery-session";
import { safeRedirectPath } from "@/lib/auth/safe-redirect";
import { resolveSiteOrigin } from "@/lib/auth/site-origin";
import { createClient } from "@/lib/supabase/server";
import {
  signInSchema,
  signUpErrorMessage,
  signUpSchema,
} from "@/lib/validation/credentials";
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
  const credentials = signInSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  // Only a path on this site: an absolute URL here would be an open redirect.
  const requestedRedirect = safeRedirectPath(formData.get("redirect"));

  if (!credentials.success) {
    redirect(
      `/login?error=${encodeURIComponent(
        authErrorMessage({ code: "invalid_credentials" }, "login"),
      )}`,
    );
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword(
    credentials.data,
  );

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
  const credentials = signUpSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!credentials.success) {
    redirect(
      `/login?error=${encodeURIComponent(signUpErrorMessage(credentials.error))}&mode=signup`,
    );
  }

  // The confirmation email links back to the deployment the person signed up
  // on. Without this Supabase uses its project-wide "Site URL", which can be a
  // different (or protected) deployment.
  const origin = resolveSiteOrigin(
    await headers(),
    process.env.NEXT_PUBLIC_SITE_URL,
  );

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    ...credentials.data,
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
        hasRecoverySession: false,
        updateError: null,
        onboarded: false,
      }),
    );
  }

  const supabase = (await createClient()) as unknown as AppSupabaseClient;
  const user = await recoveryUser(supabase, new Date());

  if (!user) {
    redirect(
      passwordUpdateRedirect({
        password,
        confirm,
        hasRecoverySession: false,
        updateError: null,
        onboarded: false,
      }),
    );
  }

  const { error } = await supabase.auth.updateUser({
    password: parsed.password,
  });
  if (error) {
    redirect(
      passwordUpdateRedirect({
        password,
        confirm,
        hasRecoverySession: true,
        updateError: error,
        onboarded: false,
      }),
    );
  }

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
