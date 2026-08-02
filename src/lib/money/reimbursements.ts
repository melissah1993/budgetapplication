import type { ReimbursementRecord } from "@/types/finance";

export interface ReimbursementStatusSummary {
  pendingCents: number;
  receivedCents: number;
  availableCashImpactCents: number;
  pendingCount: number;
}

export function getReimbursementStatus(
  reimbursements: ReimbursementRecord[],
): ReimbursementStatusSummary {
  let pendingCents = 0;
  let receivedCents = 0;
  let pendingCount = 0;

  for (const reimbursement of reimbursements) {
    if (reimbursement.status === "pending") {
      pendingCents += reimbursement.amountCents;
      pendingCount += 1;
    }
    if (reimbursement.status === "received") {
      receivedCents += reimbursement.amountCents;
    }
  }

  return {
    pendingCents,
    receivedCents,
    availableCashImpactCents: receivedCents,
    pendingCount,
  };
}
