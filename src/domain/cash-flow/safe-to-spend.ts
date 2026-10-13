import type {
  AccountBalance,
  SafeToSpendInput,
  SafeToSpendLineItem,
  SafeToSpendResult,
} from "@/types/finance";
import { safeToSpendInputSchema } from "@/lib/validation/finance";
import { formatCents } from "@/lib/money/format";

const LIQUID_ACCOUNT_TYPES = new Set(["checking", "cash"]);

/** The one definition of which accounts count as spendable cash. */
export function isSpendableAccount(account: AccountBalance): boolean {
  return (
    LIQUID_ACCOUNT_TYPES.has(account.accountType) && !account.isEmergencySavings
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
      "A negative result means committed obligations exceed available cash before the next paycheck; it is not clamped to zero.",
    ],
  };
}
