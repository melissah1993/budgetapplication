// Shared synthetic fixtures for plan-suggestion tests: fictional merchants,
// invented amounts, accounts ending in 1234 / 5678 / 3456.
import { categorizeTransactions } from "@/domain/categorization/categorize";
import type { CategoryAssignment } from "@/domain/categorization/categorize";
import {
  classifyMovements,
  type ClassifierAccount,
  type KeyedTransaction,
  type MovementOverride,
} from "@/domain/ingestion/classify-movements";

export const CHECKING: ClassifierAccount = {
  id: "acct-checking",
  accountType: "checking",
  role: "spending",
  maskedIdentifier: "1234",
};
export const RESERVE: ClassifierAccount = {
  id: "acct-reserve",
  accountType: "savings",
  role: "reserve",
  maskedIdentifier: "5678",
};
export const CARD: ClassifierAccount = {
  id: "acct-card",
  accountType: "credit_card",
  role: "debt",
  maskedIdentifier: "3456",
};
export const ACCOUNTS = [CHECKING, RESERVE, CARD];

let counter = 0;

/** One row; `dollars` may have cents ("412.30" style via a string). */
export function row(
  account: ClassifierAccount,
  occurredOn: string,
  direction: "inflow" | "outflow",
  amount: string,
  rawDescription: string,
): KeyedTransaction {
  counter += 1;
  const [whole, fraction = ""] = amount.split(".");
  return {
    key: `r${counter}`,
    accountId: account.id,
    source: "csv",
    externalId: null,
    occurredOn,
    amountCents: BigInt(whole!) * 100n + BigInt(fraction.padEnd(2, "0")),
    direction,
    rawDescription,
    pending: false,
  };
}

/** Classify then categorize, as the onboarding pipeline does. */
export function pipeline(
  transactions: KeyedTransaction[],
  options: {
    movementOverrides?: Map<string, MovementOverride>;
    sessionEdits?: Map<string, CategoryAssignment>;
  } = {},
) {
  return categorizeTransactions({
    transactions: classifyMovements({
      transactions,
      accounts: ACCOUNTS,
      overrides: options.movementOverrides,
    }),
    sessionEdits: options.sessionEdits,
  });
}

/** Full-quarter coverage for the given accounts: Jul 1 – Sep 30, 2026. */
export function quarter(...accounts: ClassifierAccount[]) {
  return accounts.map((account) => ({
    accountId: account.id,
    start: "2026-07-01",
    end: "2026-09-30",
  }));
}
