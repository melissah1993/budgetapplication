import type {
  AccountBalance,
  AccountType,
  SafeToSpendInput,
  SafeToSpendObligation,
  SafeToSpendLineItem,
  SafeToSpendResult,
  TransactionType,
} from "@/types/finance";
import { addDays, formatUtcDate, parseUtcDate } from "@/lib/dates/utc";
import { safeToSpendInputSchema } from "@/lib/validation/finance";
import { formatCents } from "@/lib/money/format";
import { isLiabilityType } from "@/domain/accounts/account-roles";
import type { BillRecord } from "./bills";

/** A spendable balance older than this, or never confirmed, is stale. */
export const BALANCE_FRESHNESS_DAYS = 7;

const CASH_ACCOUNT_TYPES = new Set<AccountType>(["checking", "cash"]);

/**
 * Unsettled rows that take cash out of a spendable account. Card purchases
 * are not in this set: they sit on a credit card, and the card's payment is
 * reserved as a bill. Card and debt payments are not in it either, so a
 * payment already reserved as a bill is not reserved again.
 */
const PENDING_CASH_OUTFLOW_TYPES = new Set<TransactionType>([
  "purchase",
  "fee",
  "cash_withdrawal",
  "transfer_out",
]);

const LIQUID_ACCOUNT_TYPES = new Set(["checking", "cash"]);

/** The one definition of which accounts count as spendable cash. */
export function isSpendableAccount(account: AccountBalance): boolean {
  return (
    LIQUID_ACCOUNT_TYPES.has(account.accountType) && !account.isEmergencySavings
  );
}

/**
 * Bounds for a Safe to Spend read on the user's calendar date. The service
 * replaces the end with the next open paycheck. Callers pass that date, not
 * a UTC timestamp: late evening in the user's timezone is already the next
 * UTC day (criterion 4.7).
 */
export function horizonForUserToday(today: string): {
  horizonStart: string;
  horizonEnd: string;
} {
  const instant = `${today}T00:00:00.000Z`;
  return { horizonStart: instant, horizonEnd: instant };
}

export interface StaleBalance {
  name: string;
  /** YYYY-MM-DD, or null when the balance was never confirmed. */
  confirmedOn: string | null;
}

/**
 * Spendable balances that are too old to treat as current (criterion 4.6).
 * A missing `balanceAsOf` means the caller is not reporting freshness.
 * `null` means the balance was never confirmed.
 */
export function staleSpendableBalances(
  accounts: readonly AccountBalance[],
  today: string,
): StaleBalance[] {
  const cutoff = formatUtcDate(
    addDays(parseUtcDate(today), -BALANCE_FRESHNESS_DAYS),
  );
  const stale: StaleBalance[] = [];
  for (const account of accounts) {
    if (!isSpendableAccount(account) || account.balanceAsOf === undefined) {
      continue;
    }
    const confirmedOn = account.balanceAsOf?.slice(0, 10) ?? null;
    if (confirmedOn !== null && confirmedOn >= cutoff) continue;
    stale.push({
      name: account.name?.trim() || "A checking or cash account",
      confirmedOn,
    });
  }
  return stale;
}

export function staleBalanceWarning(stale: readonly StaleBalance[]): string {
  const details = stale.map((item) =>
    item.confirmedOn
      ? `${item.name}, confirmed ${item.confirmedOn}`
      : `${item.name}, never confirmed`,
  );
  return `Safe to spend is based on stale data: ${details.join("; ")}. A balance older than ${BALANCE_FRESHNESS_DAYS} days is still used, because there is no newer one.`;
}

/**
 * A bill reserves cash when it is paid from checking or cash. A bill paid
 * from a card or other debt is reserved too; when a debt on that account
 * also reserves a minimum, `reserveLargerCardObligation` keeps one of the
 * two (rules.md Bills #3). An unknown account is reserved, so a missing
 * link cannot hide an obligation.
 */
export function billReservesCash(
  paymentAccountId: string | null,
  accountType: AccountType | null,
): boolean {
  if (!paymentAccountId || accountType === null) return true;
  if (isLiabilityType(accountType)) return true;
  return CASH_ACCOUNT_TYPES.has(accountType);
}

/** A debt's minimum payment, with the card or loan it is linked to. */
export interface DebtMinimumPayment extends SafeToSpendObligation {
  accountId: string | null;
}

/** A bill due in the horizon, with the account that pays it. */
export interface BillDueFromAccount extends SafeToSpendObligation {
  paymentAccountId: string | null;
}

function obligationOnly(item: SafeToSpendObligation): SafeToSpendObligation {
  return {
    id: item.id,
    label: item.label,
    amountCents: item.amountCents,
    ...(item.dueDate === undefined ? {} : { dueDate: item.dueDate }),
  };
}

/**
 * rules.md Bills #3. A card with an active debt that reserves a minimum
 * reserves the larger of that minimum and the card-paid bills due in the
 * horizon, never both. The card's payment pays for those bills, so adding
 * the two would count the money twice; taking the smaller would overstate
 * Safe to Spend when the bills are more than the minimum. A tie keeps the
 * minimum. Debts with no account, and bills on a card with no debt, are
 * unaffected.
 */
export function reserveLargerCardObligation(
  bills: readonly BillDueFromAccount[],
  minimums: readonly DebtMinimumPayment[],
): { bills: SafeToSpendObligation[]; minimums: SafeToSpendObligation[] } {
  const minimumByAccount = new Map<string, bigint>();
  for (const minimum of minimums) {
    if (minimum.accountId === null || minimum.amountCents <= 0n) continue;
    minimumByAccount.set(
      minimum.accountId,
      (minimumByAccount.get(minimum.accountId) ?? 0n) + minimum.amountCents,
    );
  }
  const billsByAccount = new Map<string, bigint>();
  for (const bill of bills) {
    if (bill.paymentAccountId === null) continue;
    if (!minimumByAccount.has(bill.paymentAccountId)) continue;
    billsByAccount.set(
      bill.paymentAccountId,
      (billsByAccount.get(bill.paymentAccountId) ?? 0n) + bill.amountCents,
    );
  }
  const billsWin = (accountId: string | null) =>
    accountId !== null &&
    (billsByAccount.get(accountId) ?? 0n) >
      (minimumByAccount.get(accountId) ?? 0n);

  return {
    bills: bills
      .filter(
        (bill) =>
          bill.paymentAccountId === null ||
          !minimumByAccount.has(bill.paymentAccountId) ||
          billsWin(bill.paymentAccountId),
      )
      .map(obligationOnly),
    minimums: minimums
      .filter(
        (minimum) =>
          minimum.accountId === null ||
          !minimumByAccount.has(minimum.accountId) ||
          !billsWin(minimum.accountId),
      )
      .map(obligationOnly),
  };
}

export interface PendingCashMovement {
  accountId: string;
  transactionType: TransactionType;
  amountCents: bigint;
}

/**
 * Cash already spoken for by unsettled ledger rows (rules.md Safe to spend
 * #13). The confirmed balance is the posted balance, so these rows are not
 * in it yet. Inflows are ignored: an unsettled deposit is not spendable.
 */
export function pendingAuthorizationCents(
  movements: readonly PendingCashMovement[],
  accounts: readonly AccountBalance[],
): bigint {
  const spendable = new Set(
    accounts.filter(isSpendableAccount).map((account) => account.accountId),
  );
  let total = 0n;
  for (const movement of movements) {
    if (!spendable.has(movement.accountId)) continue;
    if (!PENDING_CASH_OUTFLOW_TYPES.has(movement.transactionType)) continue;
    if (movement.amountCents <= 0n) continue;
    total += movement.amountCents;
  }
  return total;
}

export function billsReservedFromCash<
  T extends Pick<BillRecord, "paymentAccountId">,
>(bills: readonly T[], accountTypeById: ReadonlyMap<string, AccountType>): T[] {
  return bills.filter((bill) =>
    billReservesCash(
      bill.paymentAccountId,
      bill.paymentAccountId
        ? (accountTypeById.get(bill.paymentAccountId) ?? null)
        : null,
    ),
  );
}

function sumCents(values: bigint[]): bigint {
  return values.reduce((sum, value) => sum + value, 0n);
}

function obligationLineItems(
  obligations: SafeToSpendInput["committedBills"],
  type: SafeToSpendLineItem["type"],
): SafeToSpendLineItem[] {
  return obligations.map((obligation) => ({
    type,
    label: obligation.label,
    amountCents: -obligation.amountCents,
    dueDate: obligation.dueDate,
  }));
}

/**
 * Implements the baseline safe-to-spend formula in docs/rules.md:
 * spendable_cash + confirmed_income - committed_bills - committed_minimum_debt_payments
 * - committed_extra_debt_payments - committed_savings - committed_goal_contributions
 * - required_cash_buffer - pending_authorizations.
 *
 * The result may be negative (rules.md #2) and every dollar is traceable to a
 * lineItem (rules.md #4) rather than folded into an opaque total.
 */
export function calculateSafeToSpend(
  input: SafeToSpendInput,
): SafeToSpendResult {
  safeToSpendInputSchema.parse(input);

  const liquidCashCents = sumCents(
    input.accounts
      .filter(isSpendableAccount)
      .map((account) => account.balanceCents),
  );

  const lineItems: SafeToSpendLineItem[] = [
    {
      type: "spendable_cash",
      label: "Spendable checking/cash balances",
      amountCents: liquidCashCents,
    },
    {
      type: "confirmed_income",
      label: "Confirmed income before next paycheck",
      amountCents: input.confirmedIncomeCents,
    },
    ...obligationLineItems(input.committedBills, "committed_bill"),
    ...obligationLineItems(
      input.committedMinimumDebtPayments,
      "minimum_debt_payment",
    ),
    ...obligationLineItems(
      input.committedExtraDebtPayments,
      "extra_debt_payment",
    ),
    ...obligationLineItems(input.committedSavings, "committed_savings"),
    ...obligationLineItems(
      input.committedGoalContributions,
      "goal_contribution",
    ),
    {
      type: "cash_buffer",
      label: "Required cash buffer",
      amountCents: -input.requiredCashBufferCents,
    },
    {
      type: "pending_authorization",
      label: "Pending authorizations",
      amountCents: -input.pendingAuthorizationsCents,
    },
  ];

  const warnings: string[] = [];

  if (
    input.emergencyWithdrawalCents !== undefined &&
    input.emergencyWithdrawalCents > 0n
  ) {
    lineItems.push({
      type: "emergency_withdrawal",
      label: "Emergency savings withdrawal (explicitly modeled)",
      amountCents: input.emergencyWithdrawalCents,
    });
    warnings.push(
      "This projection includes an explicit emergency-fund withdrawal. Confirm it keeps the emergency balance above its required floor.",
    );
  }

  const spendableCashCents = sumCents(
    lineItems
      .filter((item) => item.amountCents > 0n)
      .map((item) => item.amountCents),
  );
  const reservedCents = -sumCents(
    lineItems
      .filter((item) => item.amountCents < 0n)
      .map((item) => item.amountCents),
  );
  const amountCents = sumCents(lineItems.map((item) => item.amountCents));

  if (amountCents < 0n) {
    let runningBalance = spendableCashCents;
    let affected: SafeToSpendLineItem | undefined;
    for (const item of lineItems.filter((item) => item.amountCents < 0n)) {
      runningBalance += item.amountCents;
      if (runningBalance < 0n && !affected) {
        affected = item;
      }
    }
    warnings.push(
      `Safe to spend is negative by ${formatCents(-amountCents)}.` +
        (affected
          ? ` Obligations are underfunded starting at "${affected.label}".`
          : ""),
    );
  }

  return {
    amountCents,
    safeToSpendCents: amountCents,
    nextPaycheckDate: input.horizonEnd.slice(0, 10),
    horizonStart: input.horizonStart,
    horizonEnd: input.horizonEnd,
    spendableCashCents,
    reservedCents,
    lineItems,
    warnings,
    assumptions: [
      "Only non-emergency checking/cash account balances are treated as spendable cash.",
      "Emergency savings are excluded from safe-to-spend unless an emergency withdrawal is explicitly modeled.",
      "Pending or expected reimbursements are not counted as available cash until received.",
      "Confirmed income reflects amounts expected to post before the horizon end only.",
      "Goal funding from a budget bucket is reserved from that bucket's scheduled paycheck allocations when it has any in this horizon, and from its full period target otherwise.",
      "Credit card available credit is never treated as cash.",
      "Pending authorizations are unsettled purchases, fees, cash withdrawals, and transfers out of spendable accounts. Card purchases, and card or debt payments, are not in that sum.",
      "A negative result means committed obligations exceed available cash before the next paycheck; it is not clamped to zero.",
    ],
  };
}
