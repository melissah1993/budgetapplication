import { describe, expect, it } from "vitest";
import { getReimbursementStatus } from "@/domain/reimbursements/reimbursements";

describe("getReimbursementStatus", () => {
  it("does not count pending reimbursements as available cash", () => {
    const status = getReimbursementStatus([
      { id: "1", amountCents: 4_000n, status: "pending" },
      { id: "2", amountCents: 6_000n, status: "received" },
    ]);

    expect(status.pendingCents).toBe(4_000n);
    expect(status.availableCashImpactCents).toBe(6_000n);
  });
});
