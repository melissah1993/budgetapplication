import { LoginConsole } from "@/components/auth/login-console";
import { readColorMode } from "@/lib/theme/read-color-mode";

interface LoginPageProps {
  searchParams: Promise<{
    error?: string;
    notice?: string;
    redirect?: string;
    mode?: string;
  }>;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const params = await searchParams;

  return (
    <LoginConsole
      isSignup={params.mode === "signup"}
      colorMode={await readColorMode()}
      error={params.error}
      notice={params.notice}
      redirect={params.redirect}
    />
  );
}
