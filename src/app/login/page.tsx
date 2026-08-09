import { LoginConsole } from "@/components/auth/login-console";

interface LoginPageProps {
  searchParams: Promise<{
    error?: string;
    redirect?: string;
    mode?: string;
  }>;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const params = await searchParams;

  return (
    <LoginConsole
      isSignup={params.mode === "signup"}
      error={params.error}
      redirect={params.redirect}
    />
  );
}
