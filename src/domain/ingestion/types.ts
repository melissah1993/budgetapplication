import type { MoneyCents } from "@/types/finance";

/**
 * The canonical record every source adapter produces: CSV now (in the
 * browser), Plaid later (on the server). Everything after the adapter —
 * dedup, classification, categorization, suggestions — reads only this, so
 * the source changes how a record arrived, never how it is calculated
 * (statement-onboarding.md §2).
 */
export interface IngestedTransaction {
  /** A `financial_accounts` id the user chose for this statement. */
  accountId: string;
  source: "csv" | "plaid";
  /** The provider's transaction id (Plaid); null for CSV. */
  externalId: string | null;
  /** YYYY-MM-DD, the bank's calendar date. */
  occurredOn: string;
  /** Always > 0; the sign lives in `direction`. */
  amountCents: MoneyCents;
  direction: "inflow" | "outflow";
  /** As the bank wrote it, trimmed (rules.md Transactions #11). */
  rawDescription: string;
  pending: boolean;
}
