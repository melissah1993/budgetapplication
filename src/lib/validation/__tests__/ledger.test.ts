import { describe, expect, it } from "vitest";
import { ledgerHref, parseLedgerFilter } from "@/lib/validation/ledger";

const ACCOUNT = "3f2b8c1e-9a4d-4e6f-8b2a-1c0d9e8f7a61";

describe("parseLedgerFilter", () => {
  it("reads month, account, bucket, and group from the URL", () => {
    expect(
      parseLedgerFilter({
        month: "2026-09",
        account: ACCOUNT,
        bucket: "none",
        show: "review",
      }),
    ).toEqual({
      month: "2026-09",
      accountId: ACCOUNT,
      bucket: "none",
      show: "review",
    });
  });

  it("ignores anything that doesn't parse, so an old link still opens", () => {
    expect(
      parseLedgerFilter({
        month: "2026-13",
        account: "not-an-id",
        bucket: "groceries",
        show: "everything",
      }),
    ).toEqual({ month: null, accountId: null, bucket: null, show: "all" });
    expect(parseLedgerFilter({ month: ["2026-08", "2026-09"] }).month).toBe(
      "2026-08",
    );
  });
});

describe("ledgerHref", () => {
  it("writes only what differs from the defaults", () => {
    expect(
      ledgerHref({ month: null, accountId: null, bucket: null, show: "all" }),
    ).toBe("/transactions");
    expect(
      ledgerHref({
        month: "2026-09",
        accountId: ACCOUNT,
        bucket: null,
        show: "spending",
      }),
    ).toBe(`/transactions?month=2026-09&account=${ACCOUNT}&show=spending`);
  });
});
