/**
 * Which corrections a transaction allows (rules.md Transactions #12;
 * US-151). The database guard (`guard_transaction_correction`) enforces the
 * same rules; this is the friendly version the screen and service use.
 */
import type { TransactionType } from "@/types/finance";
import { takesBucket, type LedgerDirection } from "./ledger";

/** Types that only ever mean money in, or only money out. */
export const INFLOW_ONLY_TYPES: readonly TransactionType[] = [
  "income",
  "transfer_in",
  "refund",
  "reimbursement",
];
export const OUTFLOW_ONLY_TYPES: readonly TransactionType[] = [
  "purchase",
  "transfer_out",
  "fee",
  "cash_withdrawal",
];
/** Types whose direction depends on the account, or is unknown. */
const EITHER_WAY_TYPES: readonly TransactionType[] = [
  "credit_card_payment",
  "debt_payment",
  "interest",
  "other",
];

/**
 * The types a row may be corrected to, its own first. A matched transfer
 * or payment keeps its type (unmatching it is not offered yet). Money in
 * stays money in and money out stays money out; "other" is only ever money
 * in, so it never becomes an outflow type.
 */
export function correctionTypes(
  type: TransactionType,
  direction: LedgerDirection | null,
  paired: boolean,
): TransactionType[] {
  if (paired) return [type];
  const inward =
    direction === "in" ||
    INFLOW_ONLY_TYPES.includes(type) ||
    (direction === null && type === "other");
  const allowed = inward
    ? [...INFLOW_ONLY_TYPES, ...EITHER_WAY_TYPES]
    : [...OUTFLOW_ONLY_TYPES, ...EITHER_WAY_TYPES.filter((t) => t !== "other")];
  return [type, ...allowed.filter((t) => t !== type)];
}

export type CorrectionProblem =
  "type_not_allowed" | "bucket_not_allowed" | "bucket_not_active";

/**
 * Checks one row against a requested change. `bucketId` undefined leaves
 * the bucket alone; null clears it.
 */
export function correctionProblem(
  row: {
    transactionType: TransactionType;
    direction: LedgerDirection | null;
    paired: boolean;
    bucketId: string | null;
  },
  change: { transactionType?: TransactionType; bucketId?: string | null },
  activeBucketIds: ReadonlySet<string>,
): CorrectionProblem | null {
  const type = change.transactionType ?? row.transactionType;
  if (
    change.transactionType !== undefined &&
    !correctionTypes(row.transactionType, row.direction, row.paired).includes(
      change.transactionType,
    )
  ) {
    return "type_not_allowed";
  }
  const bucketChanges =
    change.bucketId !== undefined && change.bucketId !== row.bucketId;
  const bucket = change.bucketId === undefined ? row.bucketId : change.bucketId;
  if (
    bucket !== null &&
    (bucketChanges || type !== row.transactionType) &&
    !takesBucket(type)
  ) {
    return "bucket_not_allowed";
  }
  if (bucketChanges && bucket !== null && !activeBucketIds.has(bucket)) {
    return "bucket_not_active";
  }
  return null;
}
