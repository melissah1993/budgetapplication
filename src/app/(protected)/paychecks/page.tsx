import { getUser } from "@/lib/supabase/get-user";

export default async function PaychecksPage() {
  const user = await getUser();

  return (
    <section>
      <h1 className="text-2xl font-semibold">Paychecks</h1>
      <p className="mt-2 text-neutral-600">Authenticated as {user?.email}.</p>
    </section>
  );
}
