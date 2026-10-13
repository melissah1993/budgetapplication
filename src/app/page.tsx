import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getUser } from "@/lib/supabase/get-user";
import { readColorMode } from "@/lib/theme/read-color-mode";
import { LandingPage } from "@/components/landing/landing-page";

export const metadata: Metadata = {
  title: "Mission Control — Know what your money can safely do",
  description:
    "Mission Control turns your paychecks, bills, and goals into one clear plan, so you can see the consequence of a decision before you make it.",
};

export default async function HomePage() {
  const user = await getUser();
  if (user) {
    redirect("/dashboard");
  }

  return <LandingPage colorMode={await readColorMode()} />;
}
