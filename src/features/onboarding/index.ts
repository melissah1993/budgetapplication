import type { AccountRole, AccountType } from "@/types/finance";

export * from "./statement-draft";
export * from "./statement-review";
export * from "./plan-view";
export * from "./import-session";
export * from "./bill-suggestions";
export * from "./accounts";

/**
 * Statement-first onboarding is built ticket by ticket (ONB-10 to ONB-13).
 * Until the whole path is tested end to end, it stays off unless this build
 * sets NEXT_PUBLIC_STATEMENT_ONBOARDING=true; setup is then exactly as before.
 */
export function isStatementOnboardingEnabled(): boolean {
  return process.env.NEXT_PUBLIC_STATEMENT_ONBOARDING === "true";
}

/** What the "What we keep" step says (rules.md Security #18). */
export const CONSENT_POINTS = [
  "Your statement files are read on this device. They are never uploaded or stored.",
  "When you approve your plan, we keep each transaction's date, amount, and description, and the plan you approve.",
  "You can delete an import at any time; its transactions go with it.",
  "Nothing is sent to AI services.",
  "Deleted data stays in encrypted backups until those backups expire.",
] as const;

/** An account as the onboarding screens show it; no balance needed. */
export interface OnboardingAccount {
  id: string;
  name: string;
  accountType: AccountType;
  role: AccountRole;
  typeLabel: string;
  /** "•••• 1234", or null. */
  masked: string | null;
  /** The last four digits, a cue for matching transfers; never more. */
  lastFour: string | null;
}
