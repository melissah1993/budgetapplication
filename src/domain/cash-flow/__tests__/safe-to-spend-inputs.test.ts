import { describe, expect, it } from "vitest";
import { isoDateInTimeZone } from "@/lib/dates/time-zone";
import {
  BALANCE_FRESHNESS_DAYS,
  billReservesCash,
  horizonForUserToday,
  pendingAuthorizationCents,
  staleBalanceWarning,
  staleSpendableBalances,
} from "@/domain/cash-flow/safe-to-spend";
import type { AccountBalance } from "@/types/finance";

const checking: AccountBalance = {
  accountId: "11111111-1111-1111-1111-111111111111",
  name: "Everyday checking",
  balanceCents: 150_000n,
  isEmergencySavings: false,
  accountType: "checking",
  balanceAsOf: "2026-10-14T15:00:00.000Z",
};

describe("horizonForUserToday (4.7)", () => {
  it("uses the user's calendar date when UTC is already the next day", () => {
    // 10pm in New York on Oct 21 is 02:00 UTC on Oct 22.
    const now = new Date("2026-10-22T02:00:00.000Z");
    const today = isoDateInTimeZone(now, "America/New_York");
    expect(today).toBe("2026-10-21");
    const horizon = horizonForUserToday(today);
    expect(horizon.horizonStart.slice(0, 10)).toBe("2026-10-21");
    expect(horizon.horizonEnd.slice(0, 10)).toBe("2026-10-21");
  });
});

describe("stale spendable balances (4.6)", () => {
  const today = "2026-10-21";

  it("flags a balance older than the freshness window, and a never-confirmed one", () => {
    const stale = staleSpendableBalances(
      [
        { ...checking, balanceAsOf: "2026-10-13T12:00:00.000Z" },
        {
          ...checking,
          accountId: "22222222-2222-2222-2222-222222222222",
          name: "Wallet",
          accountType: "cash",
          balanceAsOf: null,
        },
        checking,
      ],
      today,
    );
    expect(stale).toEqual([
      { name: "Everyday checking", confirmedOn: "2026-10-13" },
      { name: "Wallet", confirmedOn: null },
    ]);
    expect(staleBalanceWarning(stale)).toContain("based on stale data");
    expect(staleBalanceWarning(stale)).toContain(
      `${BALANCE_FRESHNESS_DAYS} days`,
    );
  });

  it("treats a balance confirmed on the cutoff day as fresh", () => {
    expect(staleSpendableBalances([checking], today)).toEqual([]);
  });

  it("ignores accounts when the caller is not reporting a confirmation date", () => {
    const { balanceAsOf: _ignored, ...withoutDate } = checking;
    expect(staleSpendableBalances([withoutDate], today)).toEqual([]);
  });
});

describe("pending authorizations (Safe to spend #13)", () => {
  const card = {
    accountId: "33333333-3333-4333-8333-333333333333",
    balanceCents: 0n,
    isEmergencySavings: false,
    accountType: "credit_card" as const,
  };
  const emergencyCash = {
    ...checking,
    accountId: "44444444-4444-4444-8444-444444444444",
    accountType: "cash" as const,
    isEmergencySavings: true,
  };

  it("sums unsettled cash leaving a spendable account", () => {
    expect(
      pendingAuthorizationCents(
        [
          {
            accountId: checking.accountId,
            transactionType: "purchase",
            amountCents: 1_200n,
          },
          {
            accountId: checking.accountId,
            transactionType: "fee",
            amountCents: 300n,
          },
          {
            accountId: checking.accountId,
            transactionType: "transfer_out",
            amountCents: 500n,
          },
          {
            accountId: checking.accountId,
            transactionType: "income",
            amountCents: 50_000n,
          },
          {
            accountId: checking.accountId,
            transactionType: "credit_card_payment",
            amountCents: 4_000n,
          },
          {
            accountId: card.accountId,
            transactionType: "purchase",
            amountCents: 8_000n,
          },
          {
            accountId: emergencyCash.accountId,
            transactionType: "purchase",
            amountCents: 900n,
          },
        ],
        [checking, card, emergencyCash],
      ),
    ).toBe(2_000n);
  });
});

describe("bills paid from a card (ONB-18)", () => {
  it("reserves checking and cash, and not savings", () => {
    expect(billReservesCash(null, null, false)).toBe(true);
    expect(billReservesCash("checking-id", "checking", false)).toBe(true);
    expect(billReservesCash("cash-id", "cash", false)).toBe(true);
    expect(billReservesCash("savings-id", "savings", false)).toBe(false);
    expect(billReservesCash("missing-id", null, false)).toBe(true);
  });

  it("reserves a card-paid bill until a debt reserves the card's payment", () => {
    expect(billReservesCash("card-id", "credit_card", false)).toBe(true);
    expect(billReservesCash("card-id", "credit_card", true)).toBe(false);
    expect(billReservesCash("loan-id", "loan", false)).toBe(true);
    expect(billReservesCash("loan-id", "loan", true)).toBe(false);
  });
});
