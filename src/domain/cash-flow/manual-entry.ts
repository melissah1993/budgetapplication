/**
 * What a transaction typed in by hand becomes (rules.md Transactions #1–#4,
 * #14). Spending and money in are one row on one account. Money moved
 * between two of the user's own accounts is two linked rows, one on each,
 * so a transfer or a card or loan payment is never income or spending.
 * Pure: the caller passes the accounts, buckets, and today.
 */
import { isLiabilityType } from "@/domain/accounts/account-roles";
import type { AccountType, TransactionType } from "@/types/finance";
import { takesBucket } from "./ledger";

/** What the user says happened. Movements name a second account. */
export const MANUAL_ENTRY_KINDS = [
  "purchase",
  "fee",
  "interest",
  "cash_withdrawal",
  "income",
  "refund",
  "reimbursement",
  "transfer",
  "credit_card_payment",
  "debt_payment",
] as const;

export type ManualEntryKind = (typeof MANUAL_ENTRY_KINDS)[number];

export type ManualMovementKind = Extract<
  ManualEntryKind,
  "transfer" | "credit_card_payment" | "debt_payment"
>;

export const MANUAL_MOVEMENT_KINDS: readonly ManualMovementKind[] = [
  "transfer",
  "credit_card_payment",
  "debt_payment",
];

export function isMovementKind(
  kind: ManualEntryKind,
): kind is ManualMovementKind {
  return (MANUAL_MOVEMENT_KINDS as readonly string[]).includes(kind);
}

/**
 * Kinds that can start from an account. A card or loan is charged
 * purchases, fees, interest, and cash advances, and receives refunds; its
 * payments start from the cash account that pays it. Interest earned on
 * cash is not offered: the ledger groups interest as spending.
 */
export function manualKindsFor(accountType: AccountType): ManualEntryKind[] {
  if (isLiabilityType(accountType)) {
    return ["purchase", "fee", "interest", "cash_withdrawal", "refund"];
  }
  return [
    "purchase",
    "fee",
    "cash_withdrawal",
    "income",
    "refund",
    "reimbursement",
    "transfer",
    "credit_card_payment",
    "debt_payment",
  ];
}

/** Whether money of this kind can go to an account of this type. */
export function movementTargetFits(
  kind: ManualMovementKind,
  targetType: AccountType,
): boolean {
  if (kind === "transfer") return !isLiabilityType(targetType);
  if (kind === "credit_card_payment") return targetType === "credit_card";
  return targetType === "loan" || targetType === "mortgage";
}

/** The row type a single-account kind is stored as. */
const SINGLE_ROW_TYPE: Record<
  Exclude<ManualEntryKind, ManualMovementKind>,
  TransactionType
> = {
  purchase: "purchase",
  fee: "fee",
  interest: "interest",
  cash_withdrawal: "cash_withdrawal",
  income: "income",
  refund: "refund",
  reimbursement: "reimbursement",
};

/** The two row types of a movement: the side it left, the side it reached. */
const MOVEMENT_ROW_TYPES: Record<
  ManualMovementKind,
  { from: TransactionType; to: TransactionType }
> = {
  transfer: { from: "transfer_out", to: "transfer_in" },
  credit_card_payment: {
    from: "credit_card_payment",
    to: "credit_card_payment",
  },
  debt_payment: { from: "debt_payment", to: "debt_payment" },
};

export interface ManualEntry {
  kind: ManualEntryKind;
  accountId: string;
  /** The account a movement reaches; null for every other kind. */
  toAccountId: string | null;
  occurredOn: string;
  amountCents: bigint;
  description: string;
  bucketId: string | null;
}

export interface ManualEntryContext {
  /** The user's open accounts. */
  accounts: ReadonlyArray<{ id: string; accountType: AccountType }>;
  activeBucketIds: ReadonlySet<string>;
  /** Today in the user's timezone, YYYY-MM-DD. */
  today: string;
}

export interface ManualRow {
  side: "from" | "to";
  accountId: string;
  transactionType: TransactionType;
  amountCents: bigint;
  occurredOn: string;
  description: string;
  bucketId: string | null;
  /** The other row of a movement. */
  pairedWith: "from" | "to" | null;
}

export type ManualEntryProblem =
  | "unknown_account"
  | "kind_not_allowed"
  | "missing_target"
  | "same_account"
  | "target_not_allowed"
  | "bucket_not_allowed"
  | "unknown_bucket"
  | "future_date"
  | "not_positive";

export type ManualEntryPlan =
  { ok: true; rows: ManualRow[] } | { ok: false; problem: ManualEntryProblem };

export function planManualEntry(
  entry: ManualEntry,
  context: ManualEntryContext,
): ManualEntryPlan {
  const byId = new Map(
    context.accounts.map((account) => [account.id.toLowerCase(), account]),
  );
  const from = byId.get(entry.accountId.toLowerCase());
  if (!from) return { ok: false, problem: "unknown_account" };
  if (!manualKindsFor(from.accountType).includes(entry.kind)) {
    return { ok: false, problem: "kind_not_allowed" };
  }
  if (entry.amountCents <= 0n) return { ok: false, problem: "not_positive" };
  // A transaction that hasn't happened yet is a plan, not a ledger row.
  if (entry.occurredOn > context.today) {
    return { ok: false, problem: "future_date" };
  }

  if (isMovementKind(entry.kind)) {
    if (entry.bucketId !== null) {
      return { ok: false, problem: "bucket_not_allowed" };
    }
    if (entry.toAccountId === null) {
      return { ok: false, problem: "missing_target" };
    }
    const to = byId.get(entry.toAccountId.toLowerCase());
    if (!to) return { ok: false, problem: "unknown_account" };
    if (to.id.toLowerCase() === from.id.toLowerCase()) {
      return { ok: false, problem: "same_account" };
    }
    if (!movementTargetFits(entry.kind, to.accountType)) {
      return { ok: false, problem: "target_not_allowed" };
    }
    const types = MOVEMENT_ROW_TYPES[entry.kind];
    const row = (side: "from" | "to"): ManualRow => ({
      side,
      accountId: side === "from" ? from.id : to.id,
      transactionType: types[side],
      amountCents: entry.amountCents,
      occurredOn: entry.occurredOn,
      description: entry.description,
      bucketId: null,
      pairedWith: side === "from" ? "to" : "from",
    });
    return { ok: true, rows: [row("from"), row("to")] };
  }

  if (entry.toAccountId !== null) {
    return { ok: false, problem: "kind_not_allowed" };
  }
  const transactionType = SINGLE_ROW_TYPE[entry.kind];
  if (entry.bucketId !== null) {
    if (!takesBucket(transactionType)) {
      return { ok: false, problem: "bucket_not_allowed" };
    }
    const active = new Set(
      [...context.activeBucketIds].map((id) => id.toLowerCase()),
    );
    if (!active.has(entry.bucketId.toLowerCase())) {
      return { ok: false, problem: "unknown_bucket" };
    }
  }
  return {
    ok: true,
    rows: [
      {
        side: "from",
        accountId: from.id,
        transactionType,
        amountCents: entry.amountCents,
        occurredOn: entry.occurredOn,
        description: entry.description,
        bucketId: entry.bucketId,
        pairedWith: null,
      },
    ],
  };
}
