/**
 * Observed monthly amounts (ONB-7; statement-onboarding.md §6.5): what the
 * statements show was spent, per category and complete month. History only
 * — nothing here is a suggestion.
 *
 *   net(c, m) = spending in c during m − refunds and received
 *               reimbursements of c that posted in m
 *   observed(c, m) = max(net(c, m), 0)
 *
 * Transfers, card payments, savings movement, rows awaiting review,
 * unconfirmed cash, and pending rows are never in `net`.
 */
import type { CategorizedTransaction } from "@/domain/categorization/categorize";
import {
  CATEGORIES,
  type CategoryKey,
} from "@/domain/categorization/categories";
import type { ClassifierAccount } from "@/domain/ingestion/classify-movements";
import { monthOf } from "./coverage";

export interface CategoryMonths {
  categoryKey: CategoryKey;
  /** Complete month → observed cents (never negative). */
  months: Map<string, bigint>;
  /** Complete months whose credits exceeded spending, so net was below zero. */
  creditMonths: string[];
  /** Keys of the rows counted (after one-time exclusions). */
  keys: string[];
}

export interface OneTimeItem {
  key: string;
  categoryKey: CategoryKey;
  amountCents: bigint;
  occurredOn: string;
  merchantDisplay: string;
  /** False by default; the user can include it. */
  included: boolean;
}

export interface CardActivity {
  accountId: string;
  /** Complete month → payments received minus purchases, floored at 0. */
  payDown: Map<string, bigint>;
  /** Complete month → purchases minus payments (may be negative). */
  purchasesOverPayments: Map<string, bigint>;
}

export interface ObservedSpending {
  completeMonths: string[];
  categories: CategoryMonths[];
  oneTimeItems: OneTimeItem[];
  /** Complete month → net into reserve and emergency accounts (signed). */
  savings: Map<string, bigint>;
  hasSavingsActivity: boolean;
  cards: CardActivity[];
  /** Complete month → spending no category or bucket claims. */
  uncategorized: Map<string, bigint>;
  /** Complete month → spending assigned to an existing bucket (saved rules). */
  assignedToBuckets: Map<string, bigint>;
  /** Cash withdrawals awaiting the user, over complete months. */
  unassignedCashCents: bigint;
  /** A card payment was seen without that card's statement. */
  cardSpendingNotVisible: boolean;
}

export interface ObserveInput {
  rows: readonly CategorizedTransaction[];
  accounts: readonly ClassifierAccount[];
  completeMonths: readonly string[];
  /** Keys of one-time items the user chose to include. */
  includeOneTime?: ReadonlySet<string>;
  /** Keys of rows in a recurring series; a series charge is never one-time. */
  recurringKeys?: ReadonlySet<string>;
}

const SAVINGS_ROLES = new Set(["reserve", "emergency"]);

function add(map: Map<string, bigint>, month: string, cents: bigint) {
  map.set(month, (map.get(month) ?? 0n) + cents);
}

function medianOf(values: readonly bigint[]): bigint {
  if (values.length === 0) return 0n;
  const sorted = [...values].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]!
    : (sorted[mid - 1]! + sorted[mid]!) / 2n;
}

/** The category a row counts toward, if it is a category (not a bucket). */
function categoryOf(row: CategorizedTransaction): CategoryKey | null {
  return row.assignment?.kind === "category"
    ? row.assignment.categoryKey
    : null;
}

export function observeSpending(input: ObserveInput): ObservedSpending {
  const complete = new Set(input.completeMonths);
  const accounts = new Map(input.accounts.map((a) => [a.id.toLowerCase(), a]));
  const inComplete = input.rows.filter(
    (row) => !row.pending && complete.has(monthOf(row.occurredOn)),
  );

  // --- One-time items, per category, over the whole window ------------------
  const spendByCategory = new Map<CategoryKey, CategorizedTransaction[]>();
  for (const row of inComplete) {
    const category = categoryOf(row);
    if (!category) continue;
    if (row.movement !== "spending" && row.movement !== "obligation") continue;
    const list = spendByCategory.get(category) ?? [];
    list.push(row);
    spendByCategory.set(category, list);
  }

  const oneTimeItems: OneTimeItem[] = [];
  const excluded = new Set<string>();
  for (const [categoryKey, rows] of spendByCategory) {
    // Only discretionary spending can be set aside as one-time. A lumpy
    // essential (a quarterly premium seen once) stays in, so the essential
    // suggestion errs high rather than to $0 (rules.md Bills #5).
    if (CATEGORIES[categoryKey].bucketType !== "discretionary") continue;
    const total = rows.reduce((sum, row) => sum + row.amountCents, 0n);
    const perMonth = new Map<string, bigint>();
    for (const month of input.completeMonths) perMonth.set(month, 0n);
    for (const row of rows)
      add(perMonth, monthOf(row.occurredOn), row.amountCents);
    const medianMonth = medianOf([...perMonth.values()]);
    for (const row of rows) {
      if (input.recurringKeys?.has(row.key)) continue;
      // Over half the window's total and over twice the median month.
      if (row.amountCents * 2n > total && row.amountCents > medianMonth * 2n) {
        const included = input.includeOneTime?.has(row.key) ?? false;
        oneTimeItems.push({
          key: row.key,
          categoryKey,
          amountCents: row.amountCents,
          occurredOn: row.occurredOn,
          merchantDisplay: row.merchant.display,
          included,
        });
        if (!included) excluded.add(row.key);
      }
    }
  }

  // --- Category nets --------------------------------------------------------
  const nets = new Map<
    CategoryKey,
    { months: Map<string, bigint>; keys: string[] }
  >();
  const uncategorized = new Map<string, bigint>();
  const assignedToBuckets = new Map<string, bigint>();
  for (const row of inComplete) {
    // A refund or reimbursement of a set-aside item is set aside with it.
    if (
      excluded.has(row.key) ||
      (row.pairKey !== null &&
        excluded.has(row.pairKey) &&
        row.direction === "inflow")
    )
      continue;
    const month = monthOf(row.occurredOn);
    const isSpend =
      row.movement === "spending" || row.movement === "obligation";
    const isOffset =
      row.movement === "refund" || row.movement === "reimbursement";
    if (!isSpend && !isOffset) continue;
    const signed = isSpend ? row.amountCents : -row.amountCents;

    if (row.assignment?.kind === "bucket") {
      add(assignedToBuckets, month, signed);
      continue;
    }
    const category = categoryOf(row);
    if (!category) {
      add(uncategorized, month, signed);
      continue;
    }
    const entry = nets.get(category) ?? {
      months: new Map<string, bigint>(),
      keys: [],
    };
    add(entry.months, month, signed);
    entry.keys.push(row.key);
    nets.set(category, entry);
  }

  const categories: CategoryMonths[] = [...nets]
    .map(([categoryKey, { months, keys }]) => {
      const observed = new Map<string, bigint>();
      const creditMonths: string[] = [];
      for (const month of input.completeMonths) {
        const net = months.get(month) ?? 0n;
        if (net < 0n) creditMonths.push(month);
        observed.set(month, net > 0n ? net : 0n);
      }
      return { categoryKey, months: observed, creditMonths, keys };
    })
    .sort((a, b) => (a.categoryKey < b.categoryKey ? -1 : 1));

  for (const map of [uncategorized, assignedToBuckets]) {
    for (const month of input.completeMonths) {
      const value = map.get(month) ?? 0n;
      map.set(month, value > 0n ? value : 0n);
    }
  }

  // --- Savings, cards, cash -------------------------------------------------
  const savings = new Map<string, bigint>(
    input.completeMonths.map((m) => [m, 0n]),
  );
  let hasSavingsActivity = false;
  const cardMaps = new Map<
    string,
    { payments: Map<string, bigint>; purchases: Map<string, bigint> }
  >();
  let unassignedCashCents = 0n;
  let cardSpendingNotVisible = false;

  for (const row of input.rows) {
    if (row.reasons.includes("card_spending_not_visible"))
      cardSpendingNotVisible = true;
  }

  for (const row of inComplete) {
    const month = monthOf(row.occurredOn);
    const account = accounts.get(row.accountId.toLowerCase());

    // Savings: counted on the savings account's side of a matched transfer.
    if (
      row.movement === "transfer" &&
      account &&
      SAVINGS_ROLES.has(account.role)
    ) {
      if (
        row.transferPurpose === "savings_contribution" &&
        row.direction === "inflow"
      ) {
        add(savings, month, row.amountCents);
        hasSavingsActivity = true;
      } else if (
        row.transferPurpose === "savings_withdrawal" &&
        row.direction === "outflow"
      ) {
        add(savings, month, -row.amountCents);
        hasSavingsActivity = true;
      }
    }

    if (account?.accountType === "credit_card") {
      const card = cardMaps.get(account.id) ?? {
        payments: new Map(),
        purchases: new Map(),
      };
      if (row.movement === "card_payment" && row.direction === "inflow") {
        add(card.payments, month, row.amountCents);
      } else if (row.movement === "spending" && row.direction === "outflow") {
        add(card.purchases, month, row.amountCents);
      } else if (row.movement === "refund") {
        add(card.purchases, month, -row.amountCents);
      }
      cardMaps.set(account.id, card);
    }

    if (
      row.transactionType === "cash_withdrawal" &&
      row.movement === "needs_review"
    ) {
      unassignedCashCents += row.amountCents;
    }
  }

  const cards: CardActivity[] = [...cardMaps]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([accountId, { payments, purchases }]) => {
      const payDown = new Map<string, bigint>();
      const purchasesOverPayments = new Map<string, bigint>();
      for (const month of input.completeMonths) {
        const diff = (purchases.get(month) ?? 0n) - (payments.get(month) ?? 0n);
        purchasesOverPayments.set(month, diff);
        payDown.set(month, diff < 0n ? -diff : 0n);
      }
      return { accountId, payDown, purchasesOverPayments };
    });

  return {
    completeMonths: [...input.completeMonths],
    categories,
    oneTimeItems,
    savings,
    hasSavingsActivity,
    cards,
    uncategorized,
    assignedToBuckets,
    unassignedCashCents,
    cardSpendingNotVisible,
  };
}
