import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ConsentStep } from "@/components/setup/import/consent-step";
import { ImportAccountsStep } from "@/components/setup/import/import-accounts-step";
import { PathChoiceStep } from "@/components/setup/import/path-choice-step";
import { StatementCard } from "@/components/setup/import/statement-card";
import { StatementsStep } from "@/components/setup/import/statements-step";
import {
  CONSENT_POINTS,
  draftFromPdf,
  draftFromText,
  type OnboardingAccount,
} from "@/features/onboarding";

// The dialog imports server actions; rendering must not load the server.
vi.mock("@/server/actions/accounts", () => ({
  saveAccountAction: vi.fn(),
  setAccountClosedAction: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const noop = () => {};
const ACCOUNTS: OnboardingAccount[] = [
  {
    id: "a1",
    name: "Everyday checking",
    accountType: "checking",
    role: "spending",
    typeLabel: "Checking",
    masked: "•••• 1234",
    lastFour: "1234",
  },
];

function text(markup: string) {
  return markup.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
}

describe("PathChoiceStep", () => {
  it("offers both paths as equals, import recommended", () => {
    const html = text(
      renderToStaticMarkup(
        createElement(PathChoiceStep, {
          onImport: noop,
          onManual: noop,
          onBack: noop,
        }),
      ),
    );
    expect(html).toContain("Import statements");
    expect(html).toContain("Set it up myself");
    expect(html).toContain("Recommended");
    expect(html).toContain("before anything is saved");
  });
});

describe("ConsentStep", () => {
  it("states every point of what is kept, then asks for an explicit yes", () => {
    const html = renderToStaticMarkup(
      createElement(ConsentStep, { onAgree: noop, onBack: noop }),
    );
    for (const point of CONSENT_POINTS) {
      expect(html).toContain(point.replace(/'/g, "&#x27;"));
    }
    expect(text(html)).toContain("I understand");
  });
});

describe("ImportAccountsStep", () => {
  it("asks for an account first, and continuing waits for one", () => {
    const html = renderToStaticMarkup(
      createElement(ImportAccountsStep, {
        accounts: [],
        onBack: noop,
        onContinue: noop,
      }),
    );
    expect(text(html)).toContain("No accounts yet");
    expect(html).toMatch(
      /<button[^>]*disabled[^>]*>(?:(?!<\/button>).)*Continue to statements/s,
    );
  });

  it("lists accounts by name, type, and last four digits only", () => {
    const html = text(
      renderToStaticMarkup(
        createElement(ImportAccountsStep, {
          accounts: ACCOUNTS,
          onBack: noop,
          onContinue: noop,
        }),
      ),
    );
    expect(html).toContain("Everyday checking");
    expect(html).toContain("Checking · •••• 1234");
    expect(html).toContain("Add another account");
  });
});

describe("StatementsStep and StatementCard", () => {
  it("starts empty, says files stay on the device, and cannot continue", () => {
    const html = renderToStaticMarkup(
      createElement(StatementsStep, {
        accounts: ACCOUNTS,
        drafts: [],
        onChange: noop,
        onBack: noop,
        onContinue: noop,
      }),
    );
    expect(text(html)).toContain("not uploaded");
    expect(text(html)).toContain("No statements yet");
    expect(html).toContain('accept=".csv,text/csv,.pdf,application/pdf"');
  });

  it("shows a mapped statement with samples to confirm and what is still to do", () => {
    const draft = draftFromText(
      "s1",
      "checking.csv",
      "Date,Description,Amount\n2026-07-02,CORNER CAFE,-4.50\n2026-07-15,SYNTHETIC PAYROLL,2000.00",
    );
    const html = text(
      renderToStaticMarkup(
        createElement(StatementCard, {
          draft,
          accounts: ACCOUNTS,
          onChange: noop,
          onRemove: noop,
        }),
      ),
    );
    expect(html).toContain("checking.csv");
    expect(html).toContain("Do these read the right way round?");
    expect(html).toContain("Money out $4.50");
    expect(html).toContain("Money in $2,000.00");
    expect(html).toContain("2 transactions read");
    expect(html).toContain("Choose the account this statement is from.");
    expect(html).toContain("Confirm the sample rows read the right way round.");
  });

  it("says how many PDF lines with a date but no amount were left out", () => {
    const at = (text: string, x: number, y: number) => ({
      text,
      x,
      y,
      width: text.length * 5,
    });
    const draft = draftFromPdf("p1", "statement.pdf", {
      ok: true,
      pages: [
        {
          items: [
            at("Closing date 10/14/2026", 72, 740),
            at("09/22", 72, 700),
            at("SYNTHETIC BOOKS", 130, 700),
            at("19.99", 515, 700),
            at("10/13", 72, 685),
            at("ZELLE PAYMENT TO", 130, 685),
          ],
        },
      ],
    });
    const html = text(
      renderToStaticMarkup(
        createElement(StatementCard, {
          draft,
          accounts: ACCOUNTS,
          onChange: noop,
          onRemove: noop,
        }),
      ),
    );
    expect(html).toContain("statement.pdf");
    expect(html).toContain("1 transactions read");
    expect(html).toContain(
      "1 line starts with a date but has no amount on the same line, so it was left out.",
    );
  });

  it("shows a file problem in plain words and nothing else", () => {
    const draft = draftFromText("s2", "broken.csv", 'a,b\n"open');
    const html = text(
      renderToStaticMarkup(
        createElement(StatementCard, {
          draft,
          accounts: ACCOUNTS,
          onChange: noop,
          onRemove: noop,
        }),
      ),
    );
    expect(html).toContain("no closing quote");
    expect(html).not.toContain("Account");
  });
});
