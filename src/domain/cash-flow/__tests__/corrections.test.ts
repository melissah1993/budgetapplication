import { describe, expect, it } from "vitest";
import {
  correctionProblem,
  correctionTypes,
} from "@/domain/cash-flow/corrections";

const ACTIVE = new Set(["food"]);

describe("correctionTypes", () => {
  it("keeps money out as money out, with the row's own type first", () => {
    const types = correctionTypes("purchase", "out", false);
    expect(types[0]).toBe("purchase");
    expect(types).toContain("transfer_out");
    expect(types).toContain("credit_card_payment");
    expect(types).not.toContain("income");
    expect(types).not.toContain("refund");
    expect(types).not.toContain("other");
  });

  it("keeps money in as money in, including 'other'", () => {
    const types = correctionTypes("other", null, false);
    expect(types[0]).toBe("other");
    expect(types).toContain("income");
    expect(types).toContain("reimbursement");
    expect(types).not.toContain("purchase");
  });

  it("follows the account for either-way types", () => {
    expect(correctionTypes("credit_card_payment", "out", false)).toContain(
      "purchase",
    );
    expect(correctionTypes("credit_card_payment", "in", false)).not.toContain(
      "purchase",
    );
  });

  it("offers nothing else for a matched transfer", () => {
    expect(correctionTypes("transfer_out", "out", true)).toEqual([
      "transfer_out",
    ]);
  });
});

describe("correctionProblem", () => {
  const purchase = {
    transactionType: "purchase" as const,
    direction: "out" as const,
    paired: false,
    bucketId: null,
  };

  it("allows a bucket on spending and a type change in the same direction", () => {
    expect(
      correctionProblem(purchase, { bucketId: "food" }, ACTIVE),
    ).toBeNull();
    expect(
      correctionProblem(purchase, { transactionType: "transfer_out" }, ACTIVE),
    ).toBeNull();
  });

  it("refuses a change of direction, a bucket on a transfer, and an archived bucket", () => {
    expect(
      correctionProblem(purchase, { transactionType: "income" }, ACTIVE),
    ).toBe("type_not_allowed");
    expect(
      correctionProblem(
        purchase,
        { transactionType: "transfer_out", bucketId: "food" },
        ACTIVE,
      ),
    ).toBe("bucket_not_allowed");
    expect(correctionProblem(purchase, { bucketId: "old" }, ACTIVE)).toBe(
      "bucket_not_active",
    );
  });

  it("refuses a type that can't keep the row's bucket", () => {
    expect(
      correctionProblem(
        { ...purchase, bucketId: "food" },
        { transactionType: "transfer_out" },
        ACTIVE,
      ),
    ).toBe("bucket_not_allowed");
    expect(
      correctionProblem(
        { ...purchase, bucketId: "food" },
        { transactionType: "transfer_out", bucketId: null },
        ACTIVE,
      ),
    ).toBeNull();
  });
});
