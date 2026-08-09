import type { Metadata } from "next";
import { SetupWizard } from "@/components/setup/setup-wizard";

export const metadata: Metadata = {
  title: "Financial Setup | Mission Control",
  description: "Build your financial flight plan.",
};

export default function SetupPage() {
  return <SetupWizard />;
}
