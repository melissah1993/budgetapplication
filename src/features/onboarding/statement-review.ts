/**
 * Checking transactions (ONB-11; statement-onboarding.md §5 step 5). Turns
 * the mapped statements into classified, categorized rows, and lists what
 * the user has to decide: the review queue.
 *
 * Runs in the browser on data held in memory only. The only thing that
 * leaves the device before approval is a list of dedup hashes, to learn
 * which rows the ledger already has (§2, "Browser and server split").
 *
 * Pure functions, except `prepareStatements`, which hashes (async) and asks
 * an injected lookup for existing hashes.
 */
import type { CategoryKey } from "@/domain/categorization/categories";
import {
  categorizeTransactions,
  type CategorizedTransaction,
  type CategoryAssignment,
} from "@/domain/categorization/categorize";
import {
  classifyMovements,
  type ClassificationReason,
  type ClassifiedTransaction,
  type ClassifierAccount,
  type KeyedTransaction,
  type MovementOverride,
} from "@/domain/ingestion/classify-movements";
import {
  dedupHashesByAccount,
  excludeAlreadyImported,
  prepareImportBatch,
  type HashedTransaction,
} from "@/domain/ingestion/dedup";
import type { IngestedTransaction } from "@/domain/ingestion/types";
import {
  coverageMonths,
  gapWarnings,
  monthOf,
  type AccountCoverage,
  type CoverageMonths,
  type GapWarning,
} from "@/domain/plan-suggestions/coverage";
import {
  addDays,
  daysBetweenIsoDates,
  formatUtcDate,
  parseUtcDate,
} from "@/lib/dates/utc";
import type { ImportBatchInput } from "@/lib/validation/import";
import type { CategorizationRule } from "@/types/finance";
import type { OnboardingAccount } from "./index";
import { previewStatement, type StatementDraft } from "./statement-draft";

/** Uncategorized purchases above this go to the review queue (§5 step 5). */
export const REVIEW_UNCATEGORIZED_OVER_CENTS = 10_000n;

// --- Preparing: hash, drop overlaps and rows already saved -------------------

/** A run of days one account's statements cover without a break. */
type CoverageRun = AccountCoverage;

export interface PreparedStatements {
  /** Posted rows not yet in the ledger, each with its dedup hash. */
  rows: HashedTransaction[];
  /** Every row the statements read, before anything is left out. */
  rowsRead: number;
  /** Copies an overlapping statement in this batch already holds. */
  overlapping: number;
  /** Rows the ledger already has; never saved twice. */
  alreadySaved: number;
  /** Rows the statement marks pending; not counted or saved. */
  pending: number;
  /** Per account, the longest unbroken run; what averages may use. */
  coverage: AccountCoverage[];
  /** Every unbroken run, per account; what the import records. */
  coverageRuns: AccountCoverage[];
  /** Accounts whose statements leave a gap between them. */
  statementGaps: GapWarning[];
  /** The ledger could not be checked; the save skips duplicates anyway. */
  ledgerCheckFailed: boolean;
}

/** Returns the hashes the ledger already has for an account, or null on failure. */
export type ExistingHashesLookup = (
  accountId: string,
  hashes: string[],
) => Promise<string[] | null>;

function nextDay(isoDate: string): string {
  return formatUtcDate(addDays(parseUtcDate(isoDate), 1));
}

/** Joins each account's statement periods into unbroken runs. */
export function coverageRunsFor(
  drafts: readonly StatementDraft[],
): CoverageRun[] {
  const byAccount = new Map<string, CoverageRun[]>();
  for (const draft of drafts) {
    if (!draft.accountId || !draft.periodStart || !draft.periodEnd) continue;
    const list = byAccount.get(draft.accountId) ?? [];
    list.push({
      accountId: draft.accountId,
      start: draft.periodStart,
      end: draft.periodEnd,
    });
    byAccount.set(draft.accountId, list);
  }
  const runs: CoverageRun[] = [];
  for (const list of byAccount.values()) {
    const sorted = [...list].sort((a, b) =>
      a.start < b.start ? -1 : a.start > b.start ? 1 : 0,
    );
    let current = { ...sorted[0]! };
    for (const next of sorted.slice(1)) {
      if (next.start <= nextDay(current.end)) {
        if (next.end > current.end) current.end = next.end;
      } else {
        runs.push(current);
        current = { ...next };
      }
    }
    runs.push(current);
  }
  return runs;
}

function runDays(run: AccountCoverage): number {
  return daysBetweenIsoDates(run.start, run.end);
}

/**
 * Reads every ready statement, hashes its rows, and leaves out overlaps,
 * pending rows, and rows the ledger already has. Statement order is kept,
 * so the same files give the same result.
 */
export async function prepareStatements(
  drafts: readonly StatementDraft[],
  lookUpExisting: ExistingHashesLookup,
): Promise<PreparedStatements> {
  const statements: IngestedTransaction[][] = drafts.map((draft) =>
    (previewStatement(draft).result?.transactions ?? []).map(
      ({ transaction }) => ({ ...transaction, accountId: draft.accountId! }),
    ),
  );
  const rowsRead = statements.reduce((sum, rows) => sum + rows.length, 0);
  const batch = await prepareImportBatch(statements);

  const existing = new Map<string, Set<string>>();
  let ledgerCheckFailed = false;
  for (const [accountId, hashes] of dedupHashesByAccount(batch.rows)) {
    const found = await lookUpExisting(accountId, hashes);
    if (found === null) ledgerCheckFailed = true;
    else existing.set(accountId, new Set(found));
  }
  const { newRows, alreadyImported } = excludeAlreadyImported(
    batch.rows,
    existing,
  );

  // Runs come out sorted per account, so each gap is between neighbours.
  const coverageRuns = coverageRunsFor(drafts);
  const longest = new Map<string, AccountCoverage>();
  const previous = new Map<string, AccountCoverage>();
  const statementGaps: GapWarning[] = [];
  for (const run of coverageRuns) {
    const before = previous.get(run.accountId);
    if (before) {
      statementGaps.push({
        accountId: run.accountId,
        from: before.end,
        to: run.start,
        days: daysBetweenIsoDates(before.end, run.start),
      });
    }
    previous.set(run.accountId, run);
    const best = longest.get(run.accountId);
    if (!best || runDays(run) > runDays(best)) longest.set(run.accountId, run);
  }

  return {
    rows: newRows,
    rowsRead,
    overlapping: batch.overlapping.length,
    alreadySaved: alreadyImported.length,
    pending: batch.pending.length,
    coverage: [...longest.values()],
    coverageRuns,
    statementGaps,
    ledgerCheckFailed,
  };
}

/** A row's key within the batch: its account and dedup hash, both stable. */
export function rowKey(row: HashedTransaction): string {
  return `${row.transaction.accountId.toLowerCase()}:${row.dedupHash}`;
}

export function classifierAccounts(
  accounts: readonly OnboardingAccount[],
): ClassifierAccount[] {
  return accounts.map((account) => ({
    id: account.id,
    accountType: account.accountType,
    role: account.role,
    maskedIdentifier: account.lastFour,
  }));
}

// --- The user's choices --------------------------------------------------------

export type ReviewKind =
  "inflow" | "transfer_out" | "card_payment" | "cash" | "uncategorized";

/** What the user says a row in the review queue is. */
export type ReviewDecision =
  | { kind: "pay" }
  | { kind: "other_income" }
  | { kind: "refund"; categoryKey: CategoryKey }
  | { kind: "reimbursement"; categoryKey: CategoryKey }
  | { kind: "transfer" }
  | { kind: "spending"; categoryKey: CategoryKey }
  | { kind: "card_payment" };

export interface ReviewChoices {
  /** Review-queue answers, by row key. */
  decisions: Record<string, ReviewDecision>;
  /** Category changes, by row key (set per merchant from the screens). */
  categories: Record<string, CategoryKey>;
  /** Merchant key → the category to remember for future imports. */
  remember: Record<string, CategoryKey>;
}

export const NO_CHOICES: ReviewChoices = {
  decisions: {},
  categories: {},
  remember: {},
};

/** The decisions each kind of review item offers, in display order. */
export const DECISIONS_FOR: Record<ReviewKind, ReviewDecision["kind"][]> = {
  inflow: ["pay", "other_income", "refund", "reimbursement", "transfer"],
  transfer_out: ["transfer", "spending", "card_payment"],
  card_payment: ["card_payment", "spending"],
  cash: ["spending", "transfer"],
  uncategorized: ["spending"],
};

export const DECISION_LABELS: Record<ReviewDecision["kind"], string> = {
  pay: "Pay",
  other_income: "Other income",
  refund: "A refund",
  reimbursement: "A reimbursement",
  transfer: "A transfer between my accounts",
  spending: "Spending",
  card_payment: "A credit card payment",
};

/** Decisions that need a category before they count. */
export function decisionNeedsCategory(kind: ReviewDecision["kind"]): boolean {
  return kind === "refund" || kind === "reimbursement" || kind === "spending";
}

function toOverride(
  decision: ReviewDecision,
  base: ClassifiedTransaction,
): MovementOverride | null {
  switch (decision.kind) {
    case "pay":
      return { movement: "income", transactionType: "income" };
    case "other_income":
      // Not pay: kept out of the income estimate, which reads pay only.
      return { movement: "income", transactionType: "other" };
    case "refund":
      return { movement: "refund", transactionType: "refund" };
    case "reimbursement":
      return { movement: "reimbursement", transactionType: "reimbursement" };
    case "transfer":
      return {
        movement: "transfer",
        transactionType:
          base.direction === "inflow" ? "transfer_in" : "transfer_out",
      };
    case "spending":
      return {
        movement: "spending",
        transactionType:
          base.transactionType === "cash_withdrawal"
            ? "cash_withdrawal"
            : "purchase",
      };
    case "card_payment":
      // Already a card payment: confirming it changes nothing, and the
      // "card spending not visible" warning must stay.
      return base.movement === "card_payment"
        ? null
        : { movement: "card_payment", transactionType: "credit_card_payment" };
  }
}

function decisionCategory(decision: ReviewDecision): CategoryKey | null {
  return "categoryKey" in decision ? decision.categoryKey : null;
}

// --- Analysis ------------------------------------------------------------------

export interface ReviewItem {
  key: string;
  kind: ReviewKind;
  accountId: string;
  occurredOn: string;
  amountCents: bigint;
  direction: "inflow" | "outflow";
  /** As the bank wrote it; shown on this screen only, never logged. */
  rawDescription: string;
  merchantKey: string;
  merchantDisplay: string;
  decision: ReviewDecision | null;
  /** The category the row has now, if any. */
  categoryKey: CategoryKey | null;
  resolved: boolean;
}

export interface CheckSummary {
  rowsRead: number;
  /** Overlapping copies plus rows already saved. */
  duplicatesSkipped: number;
  pendingLeftOut: number;
  transfersMatched: number;
  cardPaymentsMatched: number;
  refundsMatched: number;
  toReview: number;
  reviewed: number;
}

export interface StatementAnalysis {
  /** Every row to be saved, classified and categorized, with choices applied. */
  rows: CategorizedTransaction[];
  queue: ReviewItem[];
  summary: CheckSummary;
  months: CoverageMonths;
  gaps: GapWarning[];
}

/**
 * Classifies and categorizes the prepared rows, twice: once without the
 * user's choices, to find what needs review, and once with them, for the
 * totals. A decided row stays in the queue, marked resolved, so it can be
 * changed.
 *
 * `rules` are the user's saved categorization rules (imports after
 * onboarding); a rule that names a bucket files the row there.
 */
export function analyzeStatements(
  prepared: PreparedStatements,
  accounts: readonly ClassifierAccount[],
  choices: ReviewChoices,
  rules: readonly CategorizationRule[] = [],
): StatementAnalysis {
  const keyed: KeyedTransaction[] = prepared.rows.map((row) => ({
    ...row.transaction,
    key: rowKey(row),
  }));

  const base = categorizeTransactions({
    transactions: classifyMovements({ transactions: keyed, accounts }),
    rules,
  });
  const baseByKey = new Map(base.map((row) => [row.key, row]));

  const overrides = new Map<string, MovementOverride>();
  const edits = new Map<string, CategoryAssignment>();
  for (const [key, decision] of Object.entries(choices.decisions)) {
    const row = baseByKey.get(key);
    if (!row) continue;
    const override = toOverride(decision, row);
    if (override) overrides.set(key, override);
    const category = decisionCategory(decision);
    if (category) edits.set(key, { kind: "category", categoryKey: category });
  }
  for (const [key, categoryKey] of Object.entries(choices.categories)) {
    if (baseByKey.has(key) && !edits.has(key)) {
      edits.set(key, { kind: "category", categoryKey });
    }
  }

  const rows = categorizeTransactions({
    transactions: classifyMovements({
      transactions: keyed,
      accounts,
      overrides,
    }),
    rules,
    sessionEdits: edits,
  });
  const finalByKey = new Map(rows.map((row) => [row.key, row]));

  const queue: ReviewItem[] = [];
  for (const row of base) {
    const kind = reviewKind(row);
    if (!kind) continue;
    const final = finalByKey.get(row.key)!;
    const decision = choices.decisions[row.key] ?? null;
    const categoryKey =
      final.assignment?.kind === "category"
        ? final.assignment.categoryKey
        : null;
    queue.push({
      key: row.key,
      kind,
      accountId: row.accountId,
      occurredOn: row.occurredOn,
      amountCents: row.amountCents,
      direction: row.direction,
      rawDescription: row.rawDescription,
      merchantKey: row.merchant.key,
      merchantDisplay: row.merchant.display || row.rawDescription,
      decision,
      categoryKey,
      resolved:
        kind === "uncategorized" ? categoryKey !== null : decision !== null,
    });
  }
  queue.sort(
    (a, b) =>
      KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) ||
      (a.occurredOn < b.occurredOn ? -1 : a.occurredOn > b.occurredOn ? 1 : 0),
  );

  const pairs = (reason: ClassificationReason) =>
    rows.filter(
      (row) => row.direction === "outflow" && row.reasons.includes(reason),
    ).length;
  const toReview = queue.filter((item) => !item.resolved).length;

  return {
    rows,
    queue,
    summary: {
      rowsRead: prepared.rowsRead,
      duplicatesSkipped: prepared.overlapping + prepared.alreadySaved,
      pendingLeftOut: prepared.pending,
      transfersMatched: pairs("matched_transfer"),
      cardPaymentsMatched:
        pairs("matched_card_payment") + pairs("matched_loan_payment"),
      refundsMatched: rows.filter((row) =>
        row.reasons.includes("refund_of_earlier_purchase"),
      ).length,
      toReview,
      reviewed: queue.length - toReview,
    },
    months: coverageMonths(prepared.coverage),
    gaps: [...prepared.statementGaps, ...gapWarnings(prepared.coverage, rows)],
  };
}

const KIND_ORDER: ReviewKind[] = [
  "inflow",
  "transfer_out",
  "card_payment",
  "cash",
  "uncategorized",
];

function reviewKind(row: CategorizedTransaction): ReviewKind | null {
  if (row.reasons.includes("cash_withdrawal_unconfirmed")) return "cash";
  if (row.reasons.includes("transfer_to_unimported_account"))
    return "transfer_out";
  if (row.reasons.includes("card_spending_not_visible")) return "card_payment";
  if (
    row.reasons.includes("unexplained_inflow") ||
    row.reasons.includes("refund_cue_without_purchase")
  )
    return "inflow";
  if (
    row.movement === "spending" &&
    row.assignment === null &&
    row.amountCents > REVIEW_UNCATEGORIZED_OVER_CENTS
  )
    return "uncategorized";
  return null;
}

// --- Applying choices ------------------------------------------------------------

/** Sets a decision on one item, or on every unresolved item of the same merchant. */
export function decide(
  choices: ReviewChoices,
  queue: readonly ReviewItem[],
  item: ReviewItem,
  decision: ReviewDecision | null,
  options: { allFromMerchant?: boolean; remember?: boolean } = {},
): ReviewChoices {
  const targets = options.allFromMerchant
    ? queue.filter(
        (other) =>
          other.key === item.key ||
          (other.kind === item.kind &&
            other.merchantKey === item.merchantKey &&
            other.merchantKey !== "" &&
            !other.resolved),
      )
    : [item];
  const decisions = { ...choices.decisions };
  const categories = { ...choices.categories };
  for (const target of targets) {
    if (decision === null) {
      delete decisions[target.key];
      delete categories[target.key];
    } else if (
      target.kind === "uncategorized" &&
      decision.kind === "spending"
    ) {
      // A purchase only needs its category; its movement stays as it was.
      categories[target.key] = decision.categoryKey;
    } else {
      decisions[target.key] = decision;
    }
  }
  return {
    ...choices,
    decisions,
    categories,
    remember: rememberFor(
      choices.remember,
      item.merchantKey,
      decision,
      options,
    ),
  };
}

function rememberFor(
  remember: Record<string, CategoryKey>,
  merchantKey: string,
  decision: ReviewDecision | null,
  options: { remember?: boolean },
): Record<string, CategoryKey> {
  const next = { ...remember };
  const category = decision ? decisionCategory(decision) : null;
  if (options.remember && category && merchantKey.length >= 3) {
    next[merchantKey] = category;
  } else {
    delete next[merchantKey];
  }
  return next;
}

/**
 * Moves every row of one merchant in one category to another category
 * ("Recategorizing a merchant", §5 step 7). Rows the user decided in review
 * keep their decision's movement and take the new category.
 */
export function recategorizeMerchant(
  choices: ReviewChoices,
  rows: readonly CategorizedTransaction[],
  merchantKey: string,
  from: CategoryKey | null,
  to: CategoryKey,
  remember: boolean,
): ReviewChoices {
  const categories = { ...choices.categories };
  const decisions = { ...choices.decisions };
  for (const row of rows) {
    if (row.merchant.key !== merchantKey) continue;
    const current =
      row.assignment?.kind === "category" ? row.assignment.categoryKey : null;
    if (current !== from) continue;
    if (
      row.movement !== "spending" &&
      row.movement !== "obligation" &&
      row.movement !== "refund" &&
      row.movement !== "reimbursement"
    ) {
      continue;
    }
    const decision = decisions[row.key];
    if (decision && "categoryKey" in decision) {
      decisions[row.key] = { ...decision, categoryKey: to };
    } else {
      categories[row.key] = to;
    }
  }
  const nextRemember = { ...choices.remember };
  if (remember && merchantKey.length >= 3) nextRemember[merchantKey] = to;
  else delete nextRemember[merchantKey];
  return { decisions, categories, remember: nextRemember };
}

/** "Add to Miscellaneous" for every spending row with no category. */
export function categorizeUncategorized(
  choices: ReviewChoices,
  rows: readonly CategorizedTransaction[],
  to: CategoryKey,
): ReviewChoices {
  const categories = { ...choices.categories };
  for (const row of rows) {
    if (row.movement === "spending" && row.assignment === null) {
      categories[row.key] = to;
    }
  }
  return { ...choices, categories };
}

/** Merchants in a category, largest total first: what recategorizing works on. */
export interface MerchantTotal {
  merchantKey: string;
  merchantDisplay: string;
  count: number;
  totalCents: bigint;
  remembered: boolean;
}

export function merchantsIn(
  rows: readonly CategorizedTransaction[],
  categoryKey: CategoryKey | null,
  months: readonly string[],
  remember: Record<string, CategoryKey>,
): MerchantTotal[] {
  const inMonths = new Set(months);
  const byMerchant = new Map<string, MerchantTotal>();
  for (const row of rows) {
    if (row.movement !== "spending" && row.movement !== "obligation") continue;
    const current =
      row.assignment?.kind === "category" ? row.assignment.categoryKey : null;
    if (current !== categoryKey) continue;
    if (months.length > 0 && !inMonths.has(monthOf(row.occurredOn))) continue;
    const key = row.merchant.key;
    const entry = byMerchant.get(key) ?? {
      merchantKey: key,
      merchantDisplay: row.merchant.display || row.rawDescription,
      count: 0,
      totalCents: 0n,
      remembered: remember[key] !== undefined,
    };
    entry.count += 1;
    entry.totalCents += row.amountCents;
    byMerchant.set(key, entry);
  }
  return [...byMerchant.values()].sort(
    (a, b) =>
      (a.totalCents > b.totalCents
        ? -1
        : a.totalCents < b.totalCents
          ? 1
          : 0) || (a.merchantKey < b.merchantKey ? -1 : 1),
  );
}

// --- The commit payload ------------------------------------------------------------

const PAIRED_MOVEMENTS = new Set(["transfer", "card_payment", "obligation"]);

/**
 * What the save sends: the normalized fields of each approved row, never
 * the file, its other columns, or its name (privacy-architecture.md §3).
 * The server recomputes every hash before writing.
 */
export function commitBatch(
  prepared: PreparedStatements,
  analysis: StatementAnalysis,
  choices: ReviewChoices,
): ImportBatchInput {
  const hashed = new Map(prepared.rows.map((row) => [rowKey(row), row]));
  const keys = new Set(analysis.rows.map((row) => row.key));
  return {
    coverage: prepared.coverageRuns.map(({ accountId, start, end }) => ({
      accountId,
      start,
      end,
    })),
    transactions: analysis.rows.map((row) => {
      const source = hashed.get(row.key)!;
      const paired =
        PAIRED_MOVEMENTS.has(row.movement) &&
        row.pairKey !== null &&
        keys.has(row.pairKey);
      return {
        key: row.key,
        accountId: row.accountId,
        occurredOn: row.occurredOn,
        amountCents: row.amountCents.toString(),
        direction: row.direction,
        rawDescription: row.rawDescription,
        transactionType: row.transactionType,
        movement: row.movement,
        pairKey: paired ? row.pairKey : null,
        categoryKey:
          row.assignment?.kind === "category"
            ? row.assignment.categoryKey
            : null,
        bucketId:
          row.assignment?.kind === "bucket" ? row.assignment.bucketId : null,
        ordinal: source.ordinal,
        dedupHash: source.dedupHash,
      };
    }),
    remember: Object.entries(choices.remember)
      .filter(([pattern]) => pattern.length >= 3)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([matchPattern, categoryKey]) => ({ matchPattern, categoryKey })),
  };
}
