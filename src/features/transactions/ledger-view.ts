/**
 * The transaction ledger's view model: every value the screen shows, as
 * display text. Amounts stay bigint until formatted here; the sign comes
 * from the direction money moved on the row's account.
 */
import { isLiabilityType } from "@/domain/accounts/account-roles";
import { normalizeMerchant } from "@/domain/categorization/normalize-merchant";
import { correctionTypes } from "@/domain/cash-flow/corrections";
import {
  MANUAL_MOVEMENT_KINDS,
  isMovementKind,
  manualKindsFor,
  movementTargetFits,
  type ManualEntryKind,
  type ManualMovementKind,
} from "@/domain/cash-flow/manual-entry";
import { summarizeMonthlyCashFlow } from "@/domain/cash-flow/summarize-month";
import {
  ledgerDirection,
  ledgerFlag,
  takesBucket,
  type LedgerDirection,
  type LedgerFlag,
  type LedgerGroup,
} from "@/domain/cash-flow/ledger";
import { formatIsoDate, formatIsoMonth } from "@/lib/dates/format";
import { formatCents, formatSignedCents } from "@/lib/money/format";
import { ledgerHref, type LedgerFilter } from "@/lib/validation/ledger";
import type {
  AccountType,
  RecordSource,
  TransactionStatus,
  TransactionType,
} from "@/types/finance";

// --- What the service hands over ---------------------------------------------

export interface LedgerSourceRecord {
  id: string;
  accountId: string;
  bucketId: string | null;
  transactionType: TransactionType;
  status: TransactionStatus;
  amountCents: bigint;
  occurredOn: string;
  description: string | null;
  rawDescription: string | null;
  isExcludedFromSpending: boolean;
  transferPairId: string | null;
  source: RecordSource;
}

export interface LedgerSource {
  /** Today in the user's timezone: the latest date an entry may have. */
  today: string;
  span: { first: string; last: string } | null;
  filter: LedgerFilter;
  records: LedgerSourceRecord[];
  truncated: boolean;
  accounts: Array<{
    id: string;
    name: string;
    accountType: AccountType;
    maskedIdentifier: string | null;
    closedAt: string | null;
  }>;
  buckets: Array<{ id: string; name: string; archived: boolean }>;
}

// --- What the screen shows -------------------------------------------------------

export interface LedgerRowView {
  id: string;
  date: string;
  merchant: string;
  /** The bank's own text, when it differs from the merchant name. */
  raw: string | null;
  account: string;
  type: string;
  /** Null when the type never belongs in a bucket. */
  bucket: string | null;
  flag: { label: string; status: "warning" | "neutral" | "info" } | null;
  amount: string;
  /** The magnitude; `direction` says which way it moved. */
  amountCents: bigint;
  direction: LedgerDirection | null;
  /** Lowercased merchant and bank text, for the in-browser search. */
  searchText: string;
  /** What the edit dialog starts from and may offer. */
  edit: LedgerRowEdit;
}

export interface LedgerRowEdit {
  type: TransactionType;
  /** The row's own type first; one option means the type can't change. */
  typeOptions: Array<{ value: TransactionType; label: string }>;
  /** Why the type can't change, when it can't. */
  typeLockedReason: string | null;
  bucketId: string | null;
  needsReview: boolean;
  countsTowardSpending: boolean;
  /** The normalized merchant, to offer the same change on its other rows. */
  merchantKey: string;
  /** Typed in by the user, so its date and amount are what they entered. */
  entered: boolean;
  /** An entered row that isn't voided yet can be voided. */
  voidable: boolean;
}

export interface ManualKindOption {
  value: ManualEntryKind;
  label: string;
  /** Money moved to a second account of the user's. */
  movement: boolean;
  takesBucket: boolean;
}

/** What the "Add transaction" form offers. */
export interface ManualEntryOptions {
  /** Open accounts, each with the kinds that can start from it. */
  accounts: Array<LedgerOption & { kinds: ManualKindOption[] }>;
  /** Open accounts each movement can reach; the form leaves out the source. */
  targets: Record<ManualMovementKind, LedgerOption[]>;
  /** The latest date allowed, and the form's starting date. */
  today: string;
}

export interface LedgerOption {
  value: string;
  label: string;
}

export interface LedgerViewModel {
  hasTransactions: boolean;
  monthLabel: string | null;
  filter: {
    month: string;
    account: string;
    bucket: string;
    show: LedgerGroup;
  };
  filtered: boolean;
  options: {
    months: LedgerOption[];
    accounts: LedgerOption[];
    buckets: LedgerOption[];
    groups: LedgerOption[];
  };
  rows: LedgerRowView[];
  /** Active buckets: the only ones a correction can move rows into. */
  editBuckets: LedgerOption[];
  /** Null when there is no open account to add a transaction to. */
  entry: ManualEntryOptions | null;
  truncated: boolean;
  summary: Array<{ label: string; value: string; caption: string }>;
  previousMonthHref: string | null;
  nextMonthHref: string | null;
  clearHref: string;
}

const TYPE_LABELS: Record<TransactionType, string> = {
  purchase: "Purchase",
  income: "Income",
  transfer_in: "Transfer in",
  transfer_out: "Transfer out",
  credit_card_payment: "Card payment",
  debt_payment: "Loan payment",
  refund: "Refund",
  fee: "Fee",
  interest: "Interest",
  reimbursement: "Reimbursement",
  cash_withdrawal: "Cash withdrawal",
  other: "Other",
};

/** How the add form names each kind; movements say where the money went. */
const KIND_LABELS: Record<ManualEntryKind, string> = {
  purchase: "Purchase",
  fee: "Fee",
  interest: "Interest charged",
  cash_withdrawal: "Cash withdrawal",
  income: "Income",
  refund: "Refund",
  reimbursement: "Reimbursement received",
  transfer: "Transfer to another account",
  credit_card_payment: "Credit card payment",
  debt_payment: "Loan payment",
};

const FLAGS: Record<
  LedgerFlag,
  { label: string; status: "warning" | "neutral" | "info" }
> = {
  needs_review: { label: "Needs review", status: "warning" },
  pending: { label: "Pending", status: "neutral" },
  void: { label: "Voided", status: "neutral" },
  excluded: { label: "Not counted", status: "info" },
};

export const LEDGER_GROUP_LABELS: Record<LedgerGroup, string> = {
  all: "All transactions",
  spending: "Spending",
  income: "Income and refunds",
  movement: "Transfers and payments",
  review: "Needs review",
};

function monthsBetween(first: string, last: string): string[] {
  const months: string[] = [];
  let [year, mon] = first.split("-").map(Number) as [number, number];
  const [lastYear, lastMon] = last.split("-").map(Number) as [number, number];
  while (year < lastYear || (year === lastYear && mon <= lastMon)) {
    months.push(`${year}-${String(mon).padStart(2, "0")}`);
    mon += 1;
    if (mon === 13) {
      mon = 1;
      year += 1;
    }
  }
  return months;
}

function accountLabel(account: LedgerSource["accounts"][number]): string {
  return account.maskedIdentifier
    ? `${account.name} •••• ${account.maskedIdentifier}`
    : account.name;
}

function manualEntryOptions(source: LedgerSource): ManualEntryOptions | null {
  const open = source.accounts.filter((account) => account.closedAt === null);
  if (open.length === 0) return null;
  const targets = Object.fromEntries(
    MANUAL_MOVEMENT_KINDS.map((kind) => [
      kind,
      open
        .filter((account) => movementTargetFits(kind, account.accountType))
        .map((account) => ({
          value: account.id,
          label: accountLabel(account),
        })),
    ]),
  ) as Record<ManualMovementKind, LedgerOption[]>;
  return {
    accounts: open.map((account) => ({
      value: account.id,
      label: accountLabel(account),
      kinds: manualKindsFor(account.accountType)
        // A movement is offered only when some other account can receive it.
        .filter(
          (kind) =>
            !isMovementKind(kind) ||
            targets[kind].some((target) => target.value !== account.id),
        )
        .map((kind) => ({
          value: kind,
          label: KIND_LABELS[kind],
          movement: isMovementKind(kind),
          takesBucket: !isMovementKind(kind) && takesBucket(kind),
        })),
    })),
    targets,
    today: source.today,
  };
}

export function buildLedgerViewModel(source: LedgerSource): LedgerViewModel {
  const accounts = new Map(source.accounts.map((a) => [a.id.toLowerCase(), a]));
  const buckets = new Map(source.buckets.map((b) => [b.id.toLowerCase(), b]));
  const month = source.filter.month ?? "";

  const rows = source.records.map((record): LedgerRowView => {
    const account = accounts.get(record.accountId.toLowerCase());
    const direction = ledgerDirection(
      record.transactionType,
      account ? isLiabilityType(account.accountType) : false,
    );
    const merchant =
      record.description?.trim() || record.rawDescription?.trim() || "—";
    // The bank's own text, when it says more than the merchant name.
    const raw =
      record.rawDescription &&
      record.rawDescription.trim().toLowerCase() !== merchant.toLowerCase()
        ? record.rawDescription.trim()
        : null;
    const flag = ledgerFlag(record.status, record.isExcludedFromSpending);
    const bucket = record.bucketId
      ? (buckets.get(record.bucketId.toLowerCase())?.name ?? "Removed bucket")
      : takesBucket(record.transactionType)
        ? "No bucket"
        : null;
    return {
      id: record.id,
      date: formatIsoDate(record.occurredOn),
      merchant,
      raw,
      account: account
        ? account.maskedIdentifier
          ? `${account.name} •••• ${account.maskedIdentifier}`
          : account.name
        : "Unknown account",
      type: TYPE_LABELS[record.transactionType],
      bucket,
      flag: flag ? FLAGS[flag] : null,
      amount: formatSignedCents(record.amountCents, direction),
      amountCents: record.amountCents,
      direction,
      searchText: `${merchant} ${raw ?? ""}`.toLowerCase(),
      edit: {
        type: record.transactionType,
        typeOptions: correctionTypes(
          record.transactionType,
          direction,
          record.transferPairId !== null,
        ).map((value) => ({ value, label: TYPE_LABELS[value] })),
        typeLockedReason:
          record.transferPairId !== null
            ? "Matched with the other side of this transfer or payment, so its type stays."
            : null,
        bucketId: record.bucketId,
        needsReview: record.status === "pending_categorization",
        countsTowardSpending: !record.isExcludedFromSpending,
        merchantKey: normalizeMerchant(
          record.rawDescription ?? record.description ?? "",
        ).key,
        entered: record.source === "manual",
        voidable: record.source === "manual" && record.status !== "void",
      },
    };
  });

  const totals = summarizeMonthlyCashFlow(
    source.records.map((r) => ({
      id: r.id,
      transactionType: r.transactionType,
      amountCents: r.amountCents,
      occurredAt: r.occurredOn,
      accountId: r.accountId,
      status: r.status,
      isExcludedFromSpending: r.isExcludedFromSpending,
    })),
  );

  // A transfer between two of the user's accounts moves money once: count
  // the side it left, or the only side in view when the other is filtered out.
  const loaded = new Set(source.records.map((r) => r.id));
  let movedCents = 0n;
  for (const r of source.records) {
    if (r.status === "void" || r.status === "pending") continue;
    if (r.transactionType === "transfer_out") movedCents += r.amountCents;
    else if (
      r.transactionType === "transfer_in" &&
      !(r.transferPairId && loaded.has(r.transferPairId))
    ) {
      movedCents += r.amountCents;
    }
  }

  const months = source.span
    ? monthsBetween(source.span.first.slice(0, 7), source.span.last.slice(0, 7))
    : [];
  const index = months.indexOf(month);
  const withMonth = (m: string) => ledgerHref({ ...source.filter, month: m });

  return {
    hasTransactions: source.span !== null,
    monthLabel: month ? formatIsoMonth(`${month}-01`) : null,
    filter: {
      month,
      account: source.filter.accountId ?? "",
      bucket: source.filter.bucket ?? "",
      show: source.filter.show,
    },
    filtered:
      source.filter.accountId !== null ||
      source.filter.bucket !== null ||
      source.filter.show !== "all",
    options: {
      months: [...months]
        .reverse()
        .map((m) => ({ value: m, label: formatIsoMonth(`${m}-01`) })),
      accounts: source.accounts.map((a) => ({
        value: a.id,
        label: `${a.name}${a.maskedIdentifier ? ` •••• ${a.maskedIdentifier}` : ""}${a.closedAt ? " (closed)" : ""}`,
      })),
      buckets: [
        { value: "none", label: "No bucket" },
        ...source.buckets.map((b) => ({
          value: b.id,
          label: b.archived ? `${b.name} (archived)` : b.name,
        })),
      ],
      groups: (Object.keys(LEDGER_GROUP_LABELS) as LedgerGroup[]).map(
        (value) => ({ value, label: LEDGER_GROUP_LABELS[value] }),
      ),
    },
    rows,
    editBuckets: source.buckets
      .filter((b) => !b.archived)
      .map((b) => ({ value: b.id, label: b.name })),
    entry: manualEntryOptions(source),
    truncated: source.truncated,
    summary: source.span
      ? [
          {
            label: "Income",
            value: formatCents(totals.incomeCents),
            caption: "Pay and other income.",
          },
          {
            label: "Spending",
            value: formatCents(totals.spendingCents),
            caption: "Purchases, fees, and confirmed cash, less refunds.",
          },
          {
            label: "Moved between accounts",
            value: formatCents(movedCents),
            caption: "Transfers, counted once; never spending or income.",
          },
        ]
      : [],
    previousMonthHref: index > 0 ? withMonth(months[index - 1]!) : null,
    nextMonthHref:
      index >= 0 && index < months.length - 1
        ? withMonth(months[index + 1]!)
        : null,
    clearHref: ledgerHref({
      month: source.filter.month,
      accountId: null,
      bucket: null,
      show: "all",
    }),
  };
}
