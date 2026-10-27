import { LoginConsole, type LoginMode } from "@/components/auth/login-console";
import { readColorMode } from "@/lib/theme/read-color-mode";

interface LoginPageProps {
  searchParams: Promise<{
    error?: string;
    notice?: string;
    redirect?: string;
    mode?: string;
  }>;
}

function loginMode(mode: string | undefined): LoginMode {
  if (mode === "signup") return "signup";
  if (mode === "reset") return "reset";
  return "signin";
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const params = await searchParams;

  return (
    <LoginConsole
      mode={loginMode(params.mode)}
      colorMode={await readColorMode()}
      error={params.error}
      notice={params.notice}
      redirect={params.redirect}
    />
  );
}
