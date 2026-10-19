/**
 * Synthetic accounts and statements for the onboarding tests: fictional
 * merchants, invented round amounts, identifiers ending in 1234 and 5678
 * (statement-onboarding.md §7). Never real data.
 *
 * Three complete months (Jul–Sep 2026) on checking, savings, and a card:
 * - pay of $2,000 twice a month;
 * - $300 a month moved to savings (a matched transfer);
 * - $500 a month paid to the card (a matched card payment);
 * - groceries $120, a cafe $40, and a $15.49 subscription each month;
 * - three rows to review: an unexplained $60 inflow, a $100 cash
 *   withdrawal, and an uncategorized $150 purchase.
 */
import {
  classifierAccounts,
  draftFromText,
  type OnboardingAccount,
  type StatementDraft,
} from "@/features/onboarding";

export const CHECKING = "3f2b8c1e-9a4d-4e6f-8b2a-1c0d9e8f7a61";
export const SAVINGS = "3f2b8c1e-9a4d-4e6f-8b2a-1c0d9e8f7a62";
export const CARD = "3f2b8c1e-9a4d-4e6f-8b2a-1c0d9e8f7a63";

export const ACCOUNTS: OnboardingAccount[] = [
  {
    id: CHECKING,
    name: "Everyday checking",
    accountType: "checking",
    role: "spending",
    typeLabel: "Checking",
    masked: "•••• 1234",
    lastFour: "1234",
  },
  {
    id: SAVINGS,
    name: "Rainy day",
    accountType: "savings",
    role: "reserve",
    typeLabel: "Savings",
    masked: "•••• 5678",
    lastFour: "5678",
  },
  {
    id: CARD,
    name: "Travel card",
    accountType: "credit_card",
    role: "debt",
    typeLabel: "Credit card",
    masked: null,
    lastFour: null,
  },
];

export const CLASSIFIER = classifierAccounts(ACCOUNTS);

export const MONTHS = ["2026-07", "2026-08", "2026-09"];

function csv(rows: string[][]): string {
  return ["Date,Description,Amount", ...rows.map((r) => r.join(","))].join(
    "\n",
  );
}

export function statement(
  id: string,
  accountId: string,
  rows: string[][],
  start = "2026-07-01",
  end = "2026-09-30",
): StatementDraft {
  return {
    ...draftFromText(id, `${id}.csv`, csv(rows)),
    accountId,
    signConfirmed: true,
    periodStart: start,
    periodEnd: end,
  };
}

export const CHECKING_ROWS = MONTHS.flatMap((m) => [
  [`${m}-02`, "TRANSFER TO SAVINGS 5678", "-300.00"],
  [`${m}-05`, "CITY GROCERY", "-120.00"],
  [`${m}-10`, "CARD SERVICES PAYMENT", "-500.00"],
  [`${m}-15`, "SYNTHETIC PAYROLL", "2000.00"],
  [`${m}-30`, "SYNTHETIC PAYROLL", "2000.00"],
]).concat([
  ["2026-08-20", "ZELLE FROM J", "60.00"],
  ["2026-09-04", "ATM CASH WITHDRAWAL", "-100.00"],
  ["2026-09-12", "ACME WIDGETS", "-150.00"],
]);

export const SAVINGS_ROWS = MONTHS.map((m) => [
  `${m}-02`,
  "TRANSFER FROM CHECKING 1234",
  "300.00",
]);

export const CARD_ROWS = MONTHS.flatMap((m) => [
  [`${m}-08`, "CORNER CAFE", "-40.00"],
  [`${m}-11`, "PAYMENT THANK YOU", "500.00"],
  [`${m}-18`, "STREAMFLIX SUBSCRIPTION", "-15.49"],
]);

export const DRAFTS = [
  statement("checking", CHECKING, CHECKING_ROWS),
  statement("savings", SAVINGS, SAVINGS_ROWS),
  statement("card", CARD, CARD_ROWS),
];

/** A ledger with nothing in it yet. */
export const noneSaved = async () => [];
