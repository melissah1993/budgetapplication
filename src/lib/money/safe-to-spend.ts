import type {
  AccountBalance,
  CommittedBill,
  ReimbursementRecord,
  SafeToSpendResult,
} from "@/types/finance";
import { safeToSpendInputSchema } from "@/lib/validation/finance";

const LIQUID_ACCOUNT_TYPES = new Set(["checking", "cash"]);

export function calculateSafeToSpend(input: {
  accounts: AccountBalance[];
  committedBills: CommittedBill[];
  reimbursements: ReimbursementRecord[];
}): SafeToSpendResult {
  safeToSpendInputSchema.parse(input);

  const liquidCashCents = input.accounts
    .filter(
      (account) =>
        LIQUID_ACCOUNT_TYPES.has(account.accountType) &&
        !account.isEmergencySavings,
    )
    .reduce((sum, account) => sum + account.balanceCents, 0);

  const emergencySavingsCents = input.accounts
    .filter((account) => account.isEmergencySavings)
    .reduce((sum, account) => sum + account.balanceCents, 0);

  const committedBillsCents = input.committedBills
    .filter((bill) => bill.isCommitted)
    .reduce((sum, bill) => sum + bill.amountCents, 0);

  const pendingReimbursementsCents = input.reimbursements
    .filter((reimbursement) => reimbursement.status === "pending")
    .reduce((sum, reimbursement) => sum + reimbursement.amountCents, 0);

  const safeToSpendCents = Math.max(
    0,
    liquidCashCents - committedBillsCents - pendingReimbursementsCents,
  );

  return {
    liquidCashCents,
    emergencySavingsCents,
    committedBillsCents,
    pendingReimbursementsCents,
    safeToSpendCents,
    assumptions: [
      "Projection based on current liquid checking/cash balances only.",
      "Emergency savings are excluded from safe-to-spend.",
      "Committed bills and pending reimbursements reduce available cash.",
      "Credit card available credit is not treated as cash.",
    ],
  };
}
