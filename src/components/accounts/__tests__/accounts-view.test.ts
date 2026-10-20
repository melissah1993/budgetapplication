import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AccountsView } from "@/components/accounts/accounts-view";
import { summarizeAccounts } from "@/domain/accounts/account-roles";
import { buildAccountsViewModel } from "@/features/accounts";
import type { FinancialAccountRecord } from "@/types/finance";

// The view imports server actions; rendering it must not load the server.
vi.mock("@/server/actions/accounts", () => ({
  saveAccountAction: vi.fn(),
  setAccountClosedAction: vi.fn(),
}));

// No app router is mounted in a static render.
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

function account(
  overrides: Partial<FinancialAccountRecord>,
): FinancialAccountRecord {
  return {
    id: "a",
    name: "Everyday checking",
    accountType: "checking",
    role: "spending",
    institutionName: null,
    maskedIdentifier: "1234",
    balanceCents: 150_000n,
    balanceAsOf: "2026-10-15T12:00:00.000Z",
    closedAt: null,
    source: "manual",
    ...overrides,
  };
}

function render(accounts: FinancialAccountRecord[]): string {
  return renderToStaticMarkup(
    createElement(
      AccountsView,
      buildAccountsViewModel({
        groups: summarizeAccounts(accounts),
        closed: accounts.filter((entry) => entry.closedAt !== null),
      }),
    ),
  );
}

/** Synthetic accounts; amounts are illustrative only. */
const accounts = [
  account({}),
  account({
    id: "e",
    name: "Rainy day",
    accountType: "savings",
    role: "emergency",
    balanceCents: 900_000n,
  }),
  account({
    id: "c",
    name: "Travel card",
    accountType: "credit_card",
    role: "debt",
    maskedIdentifier: "9876",
    balanceCents: 340_000n,
  }),
];

describe("AccountsView", () => {
  it("separates spendable cash, protected savings, and debts", () => {
    const html = render(accounts);

    expect(html).toMatch(/<h2[^>]*>Spendable cash<\/h2>/);
    expect(html).toMatch(/<h2[^>]*>Protected savings<\/h2>/);
    expect(html).toMatch(/<h2[^>]*>Debts<\/h2>/);
    expect(html).toContain("$3,400.00 owed");
  });

  it("never shows a full account number or a grand total", () => {
    const html = render(accounts);

    expect(html).toContain("•••• 1234");
    expect(html).not.toMatch(/\d{5,}/);
    // 1500 + 9000 - 3400 would be a net-worth figure; it must not appear.
    expect(html).not.toContain("$7,100.00");
    expect(html).not.toContain("$13,900.00");
  });

  it("offers edit and close, and no delete", () => {
    const html = render(accounts);

    expect(html).toContain(">Edit Everyday checking</span>");
    expect(html).toContain(">Close Everyday checking</span>");
    expect(html.toLowerCase()).not.toContain("delete");
  });

  it("shows an empty state that says what Safe to Spend needs", () => {
    const html = render([]);

    expect(html).toContain("No accounts yet");
    expect(html).toContain("at least one checking or cash account");
  });

  it("keeps closed accounts in history with a way to reopen", () => {
    const html = render([
      account({
        id: "x",
        name: "Old checking",
        closedAt: "2026-09-01T00:00:00.000Z",
      }),
    ]);

    expect(html).toContain("Closed accounts (1)");
    expect(html).toContain('aria-label="Reopen Old checking"');
  });
});
