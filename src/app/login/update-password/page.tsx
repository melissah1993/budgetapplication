import { cookies } from "next/headers";
import { LoginConsole } from "@/components/auth/login-console";
import { RESET_GRANT_COOKIE, resetGrantHash } from "@/lib/auth/reset-grant";
import { getUser } from "@/lib/supabase/get-user";
import { readColorMode } from "@/lib/theme/read-color-mode";

interface UpdatePasswordPageProps {
  searchParams: Promise<{
    error?: string;
    notice?: string;
  }>;
}

/**
 * Reached after a reset email is opened. The callback exchanges the code once
 * and sets a one-time grant cookie. Without that grant the link was already
 * used or has expired. The page stays public so a missing session does not
 * bounce through sign-in and back.
 */
export default async function UpdatePasswordPage({
  searchParams,
}: UpdatePasswordPageProps) {
  const params = await searchParams;
  const user = await getUser();
  const cookieStore = await cookies();
  const hasGrant =
    resetGrantHash(cookieStore.get(RESET_GRANT_COOKIE)?.value) !== null;

  return (
    <LoginConsole
      mode="update"
      linkExpired={!user || !hasGrant}
      colorMode={await readColorMode()}
      error={params.error}
      notice={params.notice}
    />
  );
}
