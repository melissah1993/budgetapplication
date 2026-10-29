import { LoginConsole } from "@/components/auth/login-console";
import { recoveryUser } from "@/lib/auth/recovery-session";
import { createClient } from "@/lib/supabase/server";
import { readColorMode } from "@/lib/theme/read-color-mode";

interface UpdatePasswordPageProps {
  searchParams: Promise<{
    error?: string;
    notice?: string;
  }>;
}

async function hasRecoverySession(): Promise<boolean> {
  try {
    return (await recoveryUser(await createClient(), new Date())) !== null;
  } catch {
    // Supabase isn't configured in this environment yet; treat as signed out.
    return false;
  }
}

/**
 * Reached after a reset email is opened. The callback exchanges the code once,
 * and the session it starts is marked as a reset. Without such a session from
 * the last 15 minutes the link was already used or has expired. The page
 * stays public so a missing session does not bounce through sign-in and back.
 */
export default async function UpdatePasswordPage({
  searchParams,
}: UpdatePasswordPageProps) {
  const params = await searchParams;

  return (
    <LoginConsole
      mode="update"
      linkExpired={!(await hasRecoverySession())}
      colorMode={await readColorMode()}
      error={params.error}
      notice={params.notice}
    />
  );
}
