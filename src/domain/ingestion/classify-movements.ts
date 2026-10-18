/**
 * Movement classification (ONB-5; statement-onboarding.md §6.2).
 *
 * Decides what each imported row *is* before anything is categorized or
 * counted: money moving between the user's own accounts, a card or loan
 * payment, a refund, pay, spending — or something the user must decide.
 * The rules protect the totals (rules.md Transactions #2–#6; Budget
 * suggestions #3, #5):
 *
 * - transfers between the user's accounts are never spending or income;
 * - a card payment is never spending, since the purchases it pays already were;
 * - a refund nets against its purchase;
 * - an inflow that is not clearly pay, a refund, or a transfer goes to the
 *   user — it is never income by default;
 * - a cash withdrawal is not spending until the user confirms it.
 *
 * Pure and deterministic: same rows, accounts, and overrides → same result.
 * Every decision carries reason codes, so "why" can always be answered.
 */
import { isLiabilityType } from "@/domain/accounts/account-roles";
import { normalizeMerchant } from "@/domain/categorization/normalize-merchant";
import { daysBetweenIsoDates } from "@/lib/dates/utc";
import type {
  AccountRole,
  AccountType,
  TransactionType,
} from "@/types/finance";
import type { IngestedTransaction } from "./types";

/** An ingested row with a key that is unique within the batch. */
export interface KeyedTransaction extends IngestedTransaction {
  key: string;
}

export interface ClassifierAccount {
  id: string;
  accountType: AccountType;
  role: AccountRole;
  /** Last four digits, if known; a strong cue for transfer matching. */
  maskedIdentifier: string | null;
}

export type Movement =
  | "spending"
  | "obligation"
  | "income"
  | "transfer"
  | "card_payment"
  | "refund"
  | "reimbursement"
  | "needs_review";

export type TransferPurpose =
  "savings_contribution" | "savings_withdrawal" | "between_accounts";

/** Which obligation a debt payment is (D6: a mortgage is housing). */
export type ObligationKind = "housing" | "debt_payments";

export type ClassificationReason =
  | "user_decision"
  | "matched_transfer"
  | "matched_card_payment"
  | "matched_loan_payment"
  | "card_payment_cue"
  | "card_spending_not_visible"
  | "loan_payment_cue"
  | "mortgage_cue"
  | "refund_of_earlier_purchase"
  | "refund_cue_without_purchase"
  | "payroll_cue"
  | "interest_cue"
  | "fee_cue"
  | "cash_withdrawal_unconfirmed"
  | "transfer_to_unimported_account"
  | "unexplained_inflow"
  | "purchase";

export interface ClassifiedTransaction extends KeyedTransaction {
  transactionType: TransactionType;
  movement: Movement;
  /**
   * The other side: the matched transfer or payment, or for a refund (or a
   * user-linked reimbursement) the purchase it offsets.
   */
  pairKey: string | null;
  transferPurpose: TransferPurpose | null;
  obligationKind: ObligationKind | null;
  reasons: ClassificationReason[];
}

/** A decision the user made in review; it wins over every rule. */
export interface MovementOverride {
  movement: Movement;
  transactionType: TransactionType;
  pairKey?: string | null;
  obligationKind?: ObligationKind | null;
}

export interface ClassifyInput {
  /** Posted rows only; pending rows are never classified or committed. */
  transactions: readonly KeyedTransaction[];
  accounts: readonly ClassifierAccount[];
  overrides?: ReadonlyMap<string, MovementOverride>;
}

/** How far apart the two sides of a transfer may post, in days (B − A). */
export const TRANSFER_WINDOW = { before: -1, after: 3 } as const;
/** How long after a purchase a refund may arrive. */
export const REFUND_WINDOW_DAYS = 90;

// --- Description cues -------------------------------------------------------
// Synthetic patterns, versioned with the code. No AI.

const TRANSFER_CUE =
  /\b(transfer|xfer|trnsfr|trans to|trans from|to savings|from savings|to checking|from checking|online banking)\b/i;
const PAYMENT_WORD = /\b(e-?payment|epay|autopay|auto pay|payment|pymt|pmt)\b/i;
const CARD_ISSUER =
  /\b(amex|american express|card services|credit card|crd|discover|capital one|citi card|chase card|synchrony|barclaycard)\b/i;
const CARD_PAYMENT_CUE =
  /\b(e-?payment|epay|autopay|auto pay|card pmt|payment thank you|thank you payment)\b/i;
const MORTGAGE_CUE = /\b(mortgage|mtg|home loan)\b/i;
const LOAN_CUE =
  /\b(loan pmt|loan payment|auto loan|student loan|personal loan)\b/i;
const PAYROLL_CUE = /\b(payroll|dir ?dep|direct dep(osit)?|salary|paycheck)\b/i;
const INTEREST_CUE = /\binterest\b/i;
const FEE_CUE =
  /\b(fee|service charge|overdraft|nsf|late charge|returned item)\b/i;
const CASH_CUE = /\b(atm|cash withdrawal|cash wdl|withdrawal)\b/i;
const REFUND_CUE = /\b(refund|return|reversal)\b/i;

const CASH_ACCOUNT_TYPES: ReadonlySet<AccountType> = new Set([
  "checking",
  "savings",
  "hysa",
  "cash",
]);
const SAVINGS_ROLES: ReadonlySet<AccountRole> = new Set([
  "reserve",
  "emergency",
]);

function lastFourCue(text: string, account: ClassifierAccount | undefined) {
  const digits = account?.maskedIdentifier;
  return !!digits && new RegExp(`(^|\\D)${digits}(\\D|$)`).test(text);
}

/**
 * True when `text` names a known account's last four digits other than
 * `expected` or the row's own account: the description points elsewhere.
 */
function namesAnotherAccount(
  text: string,
  expected: ClassifierAccount,
  own: ClassifierAccount,
  accounts: readonly ClassifierAccount[],
) {
  return accounts.some(
    (account) =>
      account.id !== expected.id &&
      account.id !== own.id &&
      lastFourCue(text, account),
  );
}

function isCardPaymentText(text: string): boolean {
  return (
    CARD_PAYMENT_CUE.test(text) ||
    (CARD_ISSUER.test(text) && PAYMENT_WORD.test(text))
  );
}

interface Draft {
  transactionType: TransactionType;
  movement: Movement;
  pairKey: string | null;
  transferPurpose: TransferPurpose | null;
  obligationKind: ObligationKind | null;
  reasons: ClassificationReason[];
}

export function classifyMovements(
  input: ClassifyInput,
): ClassifiedTransaction[] {
  const accounts = new Map(input.accounts.map((a) => [a.id.toLowerCase(), a]));
  const accountOf = (tx: KeyedTransaction) =>
    accounts.get(tx.accountId.toLowerCase());
  const overrides = input.overrides ?? new Map<string, MovementOverride>();
  const rows = input.transactions.filter((tx) => !tx.pending);
  const decided = new Map<string, Draft>();

  // 0. The user's own decisions win.
  for (const tx of rows) {
    const override = overrides.get(tx.key);
    if (!override) continue;
    decided.set(tx.key, {
      transactionType: override.transactionType,
      movement: override.movement,
      pairKey: override.pairKey ?? null,
      transferPurpose: null,
      obligationKind: override.obligationKind ?? null,
      reasons: ["user_decision"],
    });
  }

  // 1. Matched transfers and payments between the user's own accounts.
  matchTransfers(rows, decided, accountOf, input.accounts);

  // 2–7. Everything else, one row at a time, in input order.
  const merchants = new Map(
    rows.map((tx) => [tx.key, normalizeMerchant(tx.rawDescription).key]),
  );
  // Refund matching consumes a purchase's amount as refunds arrive.
  const refundable = new Map<string, bigint>();

  const ordered = [...rows].sort((a, b) =>
    a.occurredOn === b.occurredOn ? 0 : a.occurredOn < b.occurredOn ? -1 : 1,
  );
  for (const tx of ordered) {
    if (decided.has(tx.key)) continue;
    const account = accountOf(tx);
    const text = tx.rawDescription;
    const onCard = account?.accountType === "credit_card";

    if (tx.direction === "outflow") {
      if (isCardPaymentText(text) && !onCard) {
        decided.set(
          tx.key,
          draft("credit_card_payment", "card_payment", [
            "card_payment_cue",
            "card_spending_not_visible",
          ]),
        );
      } else if (MORTGAGE_CUE.test(text)) {
        decided.set(tx.key, {
          ...draft("debt_payment", "obligation", ["mortgage_cue"]),
          obligationKind: "housing",
        });
      } else if (LOAN_CUE.test(text)) {
        decided.set(tx.key, {
          ...draft("debt_payment", "obligation", ["loan_payment_cue"]),
          obligationKind: "debt_payments",
        });
      } else if (INTEREST_CUE.test(text)) {
        decided.set(tx.key, draft("interest", "spending", ["interest_cue"]));
      } else if (FEE_CUE.test(text)) {
        decided.set(tx.key, draft("fee", "spending", ["fee_cue"]));
      } else if (
        CASH_CUE.test(text) &&
        account !== undefined &&
        CASH_ACCOUNT_TYPES.has(account.accountType)
      ) {
        decided.set(
          tx.key,
          draft("cash_withdrawal", "needs_review", [
            "cash_withdrawal_unconfirmed",
          ]),
        );
      } else if (TRANSFER_CUE.test(text)) {
        decided.set(
          tx.key,
          draft("transfer_out", "needs_review", [
            "transfer_to_unimported_account",
          ]),
        );
      } else {
        decided.set(tx.key, draft("purchase", "spending", ["purchase"]));
        refundable.set(tx.key, tx.amountCents);
      }
      continue;
    }

    // Inflows.
    if (onCard && (isCardPaymentText(text) || PAYMENT_WORD.test(text))) {
      decided.set(
        tx.key,
        draft("credit_card_payment", "card_payment", ["card_payment_cue"]),
      );
      continue;
    }

    const purchase = findRefundedPurchase(
      tx,
      ordered,
      decided,
      refundable,
      merchants,
    );
    if (purchase) {
      refundable.set(purchase, refundable.get(purchase)! - tx.amountCents);
      decided.set(tx.key, {
        ...draft("refund", "refund", ["refund_of_earlier_purchase"]),
        pairKey: purchase,
      });
    } else if (PAYROLL_CUE.test(text) && !onCard) {
      decided.set(tx.key, draft("income", "income", ["payroll_cue"]));
    } else if (INTEREST_CUE.test(text) && !onCard) {
      decided.set(tx.key, draft("interest", "income", ["interest_cue"]));
    } else {
      decided.set(
        tx.key,
        draft("other", "needs_review", [
          REFUND_CUE.test(text)
            ? "refund_cue_without_purchase"
            : "unexplained_inflow",
        ]),
      );
    }
  }

  return input.transactions
    .filter((tx) => !tx.pending)
    .map((tx) => ({ ...tx, ...decided.get(tx.key)! }));
}

function draft(
  transactionType: TransactionType,
  movement: Movement,
  reasons: ClassificationReason[],
): Draft {
  return {
    transactionType,
    movement,
    pairKey: null,
    transferPurpose: null,
    obligationKind: null,
    reasons,
  };
}

/**
 * Pairs an outflow on one account with an inflow of the same amount on
 * another, posted −1 to +3 days later. At least one side must carry a cue —
 * transfer or payment wording, or the other account's last four digits — so
 * an ordinary purchase is never hidden as a transfer by an unrelated inflow
 * of the same amount. Closest dates first, then the stronger cue, then input
 * order; greedy and deterministic.
 */
function matchTransfers(
  rows: readonly KeyedTransaction[],
  decided: Map<string, Draft>,
  accountOf: (tx: KeyedTransaction) => ClassifierAccount | undefined,
  accounts: readonly ClassifierAccount[],
) {
  const index = new Map(rows.map((tx, i) => [tx.key, i]));
  const open = rows.filter((tx) => !decided.has(tx.key));
  const outflows = open.filter((tx) => tx.direction === "outflow");
  const inflows = open.filter((tx) => tx.direction === "inflow");

  interface Candidate {
    out: KeyedTransaction;
    in: KeyedTransaction;
    gap: number;
    cue: number;
  }
  const candidates: Candidate[] = [];
  for (const out of outflows) {
    const from = accountOf(out);
    if (!from) continue;
    for (const inn of inflows) {
      if (inn.amountCents !== out.amountCents) continue;
      const to = accountOf(inn);
      if (!to || to.id.toLowerCase() === from.id.toLowerCase()) continue;
      const gap = daysBetweenIsoDates(out.occurredOn, inn.occurredOn);
      if (gap < TRANSFER_WINDOW.before || gap > TRANSFER_WINDOW.after) continue;
      // A side that names some other account's last four digits points
      // somewhere else; never pair against what it says.
      if (
        namesAnotherAccount(out.rawDescription, to, from, accounts) ||
        namesAnotherAccount(inn.rawDescription, from, to, accounts)
      ) {
        continue;
      }

      const toPayable =
        to.accountType === "credit_card" || isLiabilityType(to.accountType);
      let cue = 0;
      if (
        lastFourCue(out.rawDescription, to) ||
        lastFourCue(inn.rawDescription, from)
      )
        cue += 4;
      if (
        TRANSFER_CUE.test(out.rawDescription) ||
        TRANSFER_CUE.test(inn.rawDescription)
      )
        cue += 2;
      if (
        toPayable &&
        (PAYMENT_WORD.test(out.rawDescription) ||
          PAYMENT_WORD.test(inn.rawDescription))
      ) {
        cue += 2;
      }
      if (cue === 0) continue;
      candidates.push({ out, in: inn, gap, cue });
    }
  }

  candidates.sort(
    (a, b) =>
      Math.abs(a.gap) - Math.abs(b.gap) ||
      Number(a.gap < 0) - Number(b.gap < 0) ||
      b.cue - a.cue ||
      index.get(a.out.key)! - index.get(b.out.key)! ||
      index.get(a.in.key)! - index.get(b.in.key)!,
  );

  for (const { out, in: inn } of candidates) {
    if (decided.has(out.key) || decided.has(inn.key)) continue;
    const from = accountOf(out)!;
    const to = accountOf(inn)!;

    if (to.accountType === "credit_card") {
      decided.set(
        out.key,
        paired(
          "credit_card_payment",
          "card_payment",
          "matched_card_payment",
          inn.key,
        ),
      );
      decided.set(
        inn.key,
        paired(
          "credit_card_payment",
          "card_payment",
          "matched_card_payment",
          out.key,
        ),
      );
    } else if (isLiabilityType(to.accountType)) {
      // The payment is the obligation; the loan side only receives it.
      decided.set(out.key, {
        ...paired(
          "debt_payment",
          "obligation",
          "matched_loan_payment",
          inn.key,
        ),
        obligationKind:
          to.accountType === "mortgage" ? "housing" : "debt_payments",
      });
      decided.set(
        inn.key,
        paired("debt_payment", "transfer", "matched_loan_payment", out.key),
      );
    } else {
      const purpose: TransferPurpose =
        SAVINGS_ROLES.has(to.role) && !SAVINGS_ROLES.has(from.role)
          ? "savings_contribution"
          : SAVINGS_ROLES.has(from.role) && !SAVINGS_ROLES.has(to.role)
            ? "savings_withdrawal"
            : "between_accounts";
      decided.set(out.key, {
        ...paired("transfer_out", "transfer", "matched_transfer", inn.key),
        transferPurpose: purpose,
      });
      decided.set(inn.key, {
        ...paired("transfer_in", "transfer", "matched_transfer", out.key),
        transferPurpose: purpose,
      });
    }
  }
}

function paired(
  transactionType: TransactionType,
  movement: Movement,
  reason: ClassificationReason,
  pairKey: string,
): Draft {
  return { ...draft(transactionType, movement, [reason]), pairKey };
}

/**
 * The most recent earlier purchase on the same account from the same
 * merchant, within the refund window, with enough left to refund.
 */
function findRefundedPurchase(
  refund: KeyedTransaction,
  ordered: readonly KeyedTransaction[],
  decided: ReadonlyMap<string, Draft>,
  refundable: ReadonlyMap<string, bigint>,
  merchants: ReadonlyMap<string, string>,
): string | null {
  const merchant = merchants.get(refund.key);
  if (!merchant) return null;
  let best: KeyedTransaction | null = null;
  for (const tx of ordered) {
    if (tx.occurredOn > refund.occurredOn) break;
    if (tx.accountId.toLowerCase() !== refund.accountId.toLowerCase()) continue;
    if (decided.get(tx.key)?.movement !== "spending") continue;
    if (merchants.get(tx.key) !== merchant) continue;
    const left = refundable.get(tx.key);
    if (left === undefined || left < refund.amountCents) continue;
    if (
      daysBetweenIsoDates(tx.occurredOn, refund.occurredOn) > REFUND_WINDOW_DAYS
    )
      continue;
    best = tx;
  }
  return best?.key ?? null;
}
