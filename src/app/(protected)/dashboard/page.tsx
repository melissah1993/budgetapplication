import { getUser } from "@/lib/supabase/get-user";

export default async function DashboardPage() {
  const user = await getUser();

  return (
    <section>
      <h1 className="text-2xl font-semibold">Dashboard</h1>
      <p className="mt-2 text-neutral-600">
        Authenticated as {user?.email}. Decision-support views will appear here.
      </p>
    </section>
  );
}
