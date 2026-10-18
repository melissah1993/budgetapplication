/**
 * Categorization (ONB-6; statement-onboarding.md §6.1). Runs after movement
 * classification and assigns spending, refunds, and obligations to a
 * category or to one of the user's buckets. Transfers, card payments,
 * income, and rows awaiting review get no category: they are not spending.
 *
 * Precedence, first that applies wins:
 * 1. the user's edit in this session;
 * 2. the user's saved categorization rules, priority order (`apply-rules.ts`);
 * 3. what the movement already says: a refund takes its purchase's category,
 *    a mortgage is Housing, a loan payment is Debt Payments, interest and
 *    fees are Interest & fees, a confirmed cash withdrawal is Cash spending;
 * 4. the default merchant dictionary;
 * 5. uncategorized.
 *
 * Pure and deterministic. No AI; nothing leaves this function.
 */
import type { ClassifiedTransaction } from "@/domain/ingestion/classify-movements";
import type { CategorizationRule } from "@/types/finance";
import { applyCategorizationRules } from "./apply-rules";
import type { CategoryKey } from "./categories";
import { lookUpDefaultCategory } from "./default-dictionary";
import {
  normalizeMerchant,
  type NormalizedMerchant,
} from "./normalize-merchant";

/** Where a row is assigned: a suggestion category, or an existing bucket. */
export type CategoryAssignment =
  | { kind: "category"; categoryKey: CategoryKey }
  | { kind: "bucket"; bucketId: string };

export type CategorySource =
  | "session_edit"
  | "user_rule"
  | "refund_of_purchase"
  | "movement"
  | "dictionary";

export interface CategorizedTransaction extends ClassifiedTransaction {
  merchant: NormalizedMerchant;
  assignment: CategoryAssignment | null;
  categorySource: CategorySource | null;
  /** The saved rule that matched, when `categorySource` is `user_rule`. */
  matchedRuleId: string | null;
}

export interface CategorizeInput {
  transactions: readonly ClassifiedTransaction[];
  /** Saved rules for this user, already scoped to them. */
  rules?: readonly CategorizationRule[];
  /** The user's edits in this session, by transaction key. */
  sessionEdits?: ReadonlyMap<string, CategoryAssignment>;
}

const CATEGORIZABLE = new Set([
  "spending",
  "refund",
  "obligation",
  "reimbursement",
]);

function category(categoryKey: CategoryKey): CategoryAssignment {
  return { kind: "category", categoryKey };
}

export function categorizeTransactions(
  input: CategorizeInput,
): CategorizedTransaction[] {
  const rules = input.rules ?? [];
  const edits = input.sessionEdits ?? new Map<string, CategoryAssignment>();

  const first = input.transactions.map((tx): CategorizedTransaction => {
    const merchant = normalizeMerchant(tx.rawDescription);
    const none = {
      ...tx,
      merchant,
      assignment: null,
      categorySource: null,
      matchedRuleId: null,
    };
    if (!CATEGORIZABLE.has(tx.movement)) return none;

    const edit = edits.get(tx.key);
    if (edit)
      return { ...none, assignment: edit, categorySource: "session_edit" };

    // Saved rules match the raw description or the merchant key, so a rule
    // remembered from a normalized merchant still finds its rows.
    const ruled = applyCategorizationRules(tx.rawDescription, [...rules]);
    const rule = ruled.bucketId
      ? ruled
      : applyCategorizationRules(merchant.key, [...rules]);
    if (rule.bucketId) {
      return {
        ...none,
        assignment: { kind: "bucket", bucketId: rule.bucketId },
        categorySource: "user_rule",
        matchedRuleId: rule.matchedRuleId ?? null,
      };
    }

    const implied = impliedCategory(tx);
    if (implied)
      return {
        ...none,
        assignment: category(implied),
        categorySource: "movement",
      };

    const fromDictionary = lookUpDefaultCategory(merchant.key);
    if (fromDictionary) {
      return {
        ...none,
        assignment: category(fromDictionary),
        categorySource: "dictionary",
      };
    }
    return none;
  });

  // A refund or reimbursement nets against its purchase, so it takes the
  // purchase's category — unless the user or a rule placed it explicitly.
  const byKey = new Map(first.map((tx) => [tx.key, tx]));
  return first.map((tx) => {
    if (tx.movement !== "refund" && tx.movement !== "reimbursement") return tx;
    if (
      tx.categorySource === "session_edit" ||
      tx.categorySource === "user_rule"
    )
      return tx;
    const purchase = tx.pairKey ? byKey.get(tx.pairKey) : undefined;
    if (!purchase?.assignment) return tx;
    return {
      ...tx,
      assignment: purchase.assignment,
      categorySource: "refund_of_purchase",
      matchedRuleId: null,
    };
  });
}

function impliedCategory(tx: ClassifiedTransaction): CategoryKey | null {
  if (tx.movement === "obligation") {
    return tx.obligationKind === "housing" ? "housing" : "debt_payments";
  }
  if (tx.transactionType === "interest" || tx.transactionType === "fee") {
    return "interest_fees";
  }
  if (tx.transactionType === "cash_withdrawal" && tx.movement === "spending") {
    return "cash_spending";
  }
  return null;
}

/** A rule the user asked to remember, before it is tied to a bucket. */
export interface RememberedRuleDraft {
  matchType: "contains";
  /** The normalized merchant key: stable across store numbers and prefixes. */
  matchPattern: string;
  assignment: CategoryAssignment;
}

/**
 * "Remember this" on a correction. The pattern is the merchant key, which
 * `categorizeTransactions` also matches, so future rows from the same
 * merchant follow the user. Null when the description has no merchant left
 * to match on. Persisting it (with the category's bucket id) is ONB-9.
 */
export function rememberCorrection(
  tx: Pick<CategorizedTransaction, "rawDescription">,
  assignment: CategoryAssignment,
): RememberedRuleDraft | null {
  const { key } = normalizeMerchant(tx.rawDescription);
  if (key.length < 3) return null;
  return { matchType: "contains", matchPattern: key, assignment };
}
