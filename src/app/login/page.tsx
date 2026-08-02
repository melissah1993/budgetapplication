import { login, signup } from "@/server/actions/auth";

interface LoginPageProps {
  searchParams: Promise<{
    error?: string;
    redirect?: string;
    mode?: string;
  }>;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const params = await searchParams;
  const isSignup = params.mode === "signup";

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-4">
      <h1 className="mb-2 text-2xl font-semibold">Mission Control</h1>
      <p className="mb-6 text-sm text-neutral-600">
        {isSignup ? "Create your account" : "Sign in to continue"}
      </p>

      {params.error ? (
        <p className="mb-4 rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {params.error}
        </p>
      ) : null}

      <form action={isSignup ? signup : login} className="space-y-4">
        <input type="hidden" name="redirect" value={params.redirect ?? ""} />
        <div>
          <label htmlFor="email" className="mb-1 block text-sm font-medium">
            Email
          </label>
          <input
            id="email"
            name="email"
            type="email"
            required
            autoComplete="email"
            className="w-full rounded border border-neutral-300 px-3 py-2"
          />
        </div>
        <div>
          <label htmlFor="password" className="mb-1 block text-sm font-medium">
            Password
          </label>
          <input
            id="password"
            name="password"
            type="password"
            required
            minLength={8}
            autoComplete={isSignup ? "new-password" : "current-password"}
            className="w-full rounded border border-neutral-300 px-3 py-2"
          />
        </div>
        <button
          type="submit"
          className="w-full rounded bg-neutral-900 px-4 py-2 text-white"
        >
          {isSignup ? "Sign up" : "Sign in"}
        </button>
      </form>

      <p className="mt-4 text-sm text-neutral-600">
        {isSignup ? (
          <a href="/login" className="underline">
            Already have an account? Sign in
          </a>
        ) : (
          <a href="/login?mode=signup" className="underline">
            Need an account? Sign up
          </a>
        )}
      </p>
    </main>
  );
}
