import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { LedgerView } from "@/components/transactions/ledger-view";
import {
  buildLedgerViewModel,
  type LedgerSource,
} from "@/features/transactions";

// The edit dialog imports a server action; rendering must not load the server.
vi.mock("@/server/actions/transactions", () => ({
  correctTransactionsAction: vi.fn(),
  addManualTransactionAction: vi.fn(),
  voidManualTransactionAction: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

// next/form needs the app router; a plain form is enough to render.
vi.mock("next/form", () => ({
  default: ({
    children,
    action,
    className,
  }: {
    children: ReactNode;
    action: string;
    className?: string;
  }) => createElement("form", { action, className, method: "get" }, children),
}));

const CHECKING = "3f2b8c1e-9a4d-4e6f-8b2a-1c0d9e8f7a61";

function text(markup: string) {
  return markup
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ");
}

const SOURCE: LedgerSource = {
  today: "2026-10-24",
  span: { first: "2026-09-01", last: "2026-09-30" },
  filter: { month: "2026-09", accountId: null, bucket: null, show: "all" },
  truncated: false,
  accounts: [
    {
      id: CHECKING,
      name: "Everyday checking",
      accountType: "checking",
      maskedIdentifier: "1234",
      closedAt: null,
    },
  ],
  buckets: [],
  records: [
    {
      id: "t1",
      accountId: CHECKING,
      bucketId: null,
      transactionType: "purchase",
      status: "pending_categorization",
      amountCents: 15000n,
      occurredOn: "2026-09-12",
      description: "Acme Widgets",
      rawDescription: "ACME WIDGETS 00042",
      isExcludedFromSpending: false,
      transferPairId: null,
      source: "csv",
    },
  ],
};

describe("LedgerView", () => {
  it("lists a month's rows in a table, with totals and filters", () => {
    const markup = renderToStaticMarkup(
      createElement(LedgerView, buildLedgerViewModel(SOURCE)),
    );
    const html = text(markup);
    expect(markup).toContain("<table");
    expect(markup).toContain('scope="col"');
    expect(html).toContain("Transactions in September 2026, newest first");
    expect(html).toContain("Acme Widgets");
    expect(html).toContain("ACME WIDGETS 00042");
    expect(html).toContain("Needs review");
    expect(html).toContain("Money out $150.00");
    expect(html).toContain("Spending");
    expect(html).toContain("Apply filters");
    expect(html).toContain("nothing you type is sent");
    expect(html).toContain("1 transaction");
    expect(markup).toContain("Edit Acme Widgets, Sep 12, 2026");
    // Filters are a GET form: ids and fixed values only.
    expect(markup).toMatch(/<form[^>]*action="\/transactions"/);
    expect(markup).not.toContain('name="q"');
  });

  it("says when there is nothing yet, and points to Imports", () => {
    const html = text(
      renderToStaticMarkup(
        createElement(
          LedgerView,
          buildLedgerViewModel({
            ...SOURCE,
            span: null,
            filter: { ...SOURCE.filter, month: null },
            records: [],
          }),
        ),
      ),
    );
    expect(html).toContain("No transactions yet");
    expect(html).toContain("Go to Imports");
    expect(html).toContain("Add transaction");
  });

  it("says when the filters match nothing this month", () => {
    const html = text(
      renderToStaticMarkup(
        createElement(
          LedgerView,
          buildLedgerViewModel({
            ...SOURCE,
            filter: { ...SOURCE.filter, show: "income" },
            records: [],
          }),
        ),
      ),
    );
    expect(html).toContain("No transactions match these filters this month.");
    expect(html).toContain("Clear filters");
  });
});

describe("LedgerView add button", () => {
  it("offers to add a transaction when there is an open account", () => {
    const html = text(
      renderToStaticMarkup(
        createElement(LedgerView, buildLedgerViewModel(SOURCE)),
      ),
    );
    expect(html).toContain("Add transaction");
  });

  it("points to Accounts instead when there is no open account", () => {
    const html = text(
      renderToStaticMarkup(
        createElement(
          LedgerView,
          buildLedgerViewModel({
            ...SOURCE,
            accounts: [],
            span: null,
            filter: { ...SOURCE.filter, month: null },
            records: [],
          }),
        ),
      ),
    );
    expect(html).not.toContain("Add transaction");
    expect(html).toContain("Go to Accounts");
  });
});
