import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ImportsView } from "@/components/imports/imports-view";
import type { ImportListItem } from "@/features/imports/import-list";
import type { OnboardingAccount } from "@/features/onboarding";

// The view imports server actions; rendering must not load the server.
vi.mock("@/server/actions/imports", () => ({
  commitImportAction: vi.fn(),
  deleteImportAction: vi.fn(),
  existingImportHashesAction: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

function text(markup: string) {
  return markup
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ");
}

const ACCOUNT: OnboardingAccount = {
  id: "3f2b8c1e-9a4d-4e6f-8b2a-1c0d9e8f7a61",
  name: "Everyday checking",
  accountType: "checking",
  role: "spending",
  typeLabel: "Checking",
  masked: "•••• 1234",
  lastFour: "1234",
};

const ITEM: ImportListItem = {
  id: "i1",
  label: "Statements imported during setup, 2026-10-18",
  purposeLabel: "During setup",
  savedOn: "Oct 18, 2026",
  rowCount: 21,
  rowCountLabel: "21 transactions",
  accounts: [
    {
      key: "a-0",
      name: "Everyday checking (•••• 1234)",
      period: "Jul 1, 2026 – Sep 30, 2026",
    },
  ],
};

describe("ImportsView", () => {
  it("lists each import by label, date, count, and the periods it covers", () => {
    const html = text(
      renderToStaticMarkup(
        createElement(ImportsView, {
          items: [ITEM],
          accounts: [ACCOUNT],
          rules: [],
        }),
      ),
    );
    expect(html).toContain("Statements imported during setup, 2026-10-18");
    expect(html).toContain("Saved Oct 18, 2026 · 21 transactions");
    expect(html).toContain("During setup");
    expect(html).toContain(
      "Everyday checking (•••• 1234) Jul 1, 2026 – Sep 30, 2026",
    );
    expect(html).toContain("Delete import");
    expect(html).toContain("Files are read on your device and never kept");
  });

  it("starts empty, and asks for an account before importing", () => {
    const markup = renderToStaticMarkup(
      createElement(ImportsView, { items: [], accounts: [], rules: [] }),
    );
    expect(text(markup)).toContain("No imports yet");
    expect(text(markup)).toContain("Add an account first");
    expect(markup).toMatch(
      /<button[^>]*disabled[^>]*>(?:(?!<\/button>).)*Import statements/s,
    );
  });
});
