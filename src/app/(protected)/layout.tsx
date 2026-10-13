import { redirect } from "next/navigation";
import { getUser } from "@/lib/supabase/get-user";
import { AppShell } from "@/components/shell/app-shell";

export default async function ProtectedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getUser();

  if (!user) {
    redirect("/login");
  }

  return <AppShell userEmail={user.email ?? "Signed in"}>{children}</AppShell>;
}
