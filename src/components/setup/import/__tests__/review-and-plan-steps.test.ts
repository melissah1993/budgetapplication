import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CheckStep } from "@/components/setup/import/check-step";
import { PlanStep } from "@/components/setup/import/plan-step";
import { SpendingStep } from "@/components/setup/import/spending-step";
import { ReviewStep } from "@/components/setup/review-step";
import {
  suggestPlan,
  type PlanOverrides,
} from "@/domain/plan-suggestions/suggest";
import {
  acknowledgmentKey,
  analyzeStatements,
  incomeInput,
  NO_CHOICES,
  prepareStatements,
  spendingSummary,
  type IncomeDraft,
  type PreparedStatements,
} from "@/features/onboarding";
import {
  ACCOUNTS,
  CHECKING,
  CLASSIFIER,
  DRAFTS,
  noneSaved,
  statement,
} from "@/features/onboarding/__tests__/synthetic-statements";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const noop = () => {};

function text(markup: string) {
  return markup
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");
}

async function setUp(
  income: IncomeDraft = {
    mode: "stated",
    takeHome: "2000",
    cadence: "biweekly",
  },
  overrides: PlanOverrides = {},
  drafts = DRAFTS,
) {
  const prepared = await prepareStatements(drafts, noneSaved);
  const analysis = analyzeStatements(prepared, CLASSIFIER, NO_CHOICES);
  const plan = suggestPlan({
    rows: analysis.rows,
    accounts: CLASSIFIER,
    coverage: prepared.coverage,
    overrides,
    income: incomeInput(income),
  });
  return { prepared, analysis, plan };
}

function checkStep(
  prepared: PreparedStatements | null,
  analysis: ReturnType<typeof analyzeStatements> | null,
) {
  return text(
    renderToStaticMarkup(
      createElement(CheckStep, {
        accounts: ACCOUNTS,
        prepared,
        analysis,
        statementCount: 3,
        onDecide: noop,
        onBack: noop,
        onContinue: noop,
      }),
    ),
  );
}

function planStep(
  data: Awaited<ReturnType<typeof setUp>>,
  income: IncomeDraft,
  acknowledged: string | null = null,
) {
  return renderToStaticMarkup(
    createElement(PlanStep, {
      plan: data.plan,
      overrides: {},
      onOverridesChange: noop,
      rows: data.analysis.rows,
      remember: {},
      onMoveMerchant: noop,
      income,
      onIncomeChange: noop,
      acknowledged,
      onAcknowledge: noop,
      accountName: () => "Everyday checking",
      onBack: noop,
      onContinue: noop,
    }),
  );
}

describe("CheckStep", () => {
  it("says the statements are being read on this device", () => {
    const html = checkStep(null, null);
    expect(html).toContain("Reading your statements");
    expect(html).toContain("Reading 3 statements on this device");
  });

  it("shows what was read and matched, coverage, and the review queue", async () => {
    const { prepared, analysis } = await setUp();
    const html = checkStep(prepared, analysis);
    expect(html).toContain("Transfers matched 3");
    expect(html).toContain("Card and loan payments matched 3");
    expect(html).toContain("To review 3");
    expect(html).toContain(
      "Complete months, used for averages: Jul 2026, Aug 2026, Sep 2026",
    );
    expect(html).toContain("Money came in that isn't clearly pay");
    expect(html).toContain("A cash withdrawal");
    expect(html).toContain("A purchase over $100 with no category");
    expect(html).toContain("3 items still to review are left out");
  });

  it("says when every row is already saved", async () => {
    const { prepared, analysis } = await setUp();
    const html = checkStep(
      { ...prepared, rows: [], alreadySaved: prepared.rows.length },
      analysis,
    );
    expect(html).toContain("Every transaction is already here");
    expect(html).not.toContain("See your spending");
  });

  it("says when the ledger couldn't be checked, and when all is reviewed", async () => {
    const drafts = [
      statement("checking", CHECKING, [
        ["2026-07-05", "CITY GROCERY", "-20.00"],
      ]),
    ];
    const { prepared, analysis } = await setUp(undefined, {}, drafts);
    const html = checkStep({ ...prepared, ledgerCheckFailed: true }, analysis);
    expect(html).toContain(
      "couldn't check for transactions you've already saved",
    );
    expect(html).toContain("Nothing to review");
  });
});

describe("SpendingStep", () => {
  it("shows history by category and what isn't counted, never a budget", async () => {
    const { analysis, plan } = await setUp();
    const html = text(
      renderToStaticMarkup(
        createElement(SpendingStep, {
          summary: spendingSummary(plan, analysis.rows),
          rows: analysis.rows,
          remember: {},
          onMoveMerchant: noop,
          onFileUncategorized: noop,
          onBack: noop,
          onContinue: noop,
        }),
      ),
    );
    expect(html).toContain("This is history, not a budget");
    expect(html).toContain("Groceries");
    expect(html).toContain("Average of 3 months $120");
    expect(html).toContain("Moved into savings, net $300 a month");
    expect(html).toContain("$900 moved between your accounts");
    expect(html).toContain("No category yet");
    expect(html).toContain("Add all to Miscellaneous");
    // No amount here is a suggestion; suggestions come on the next step.
    expect(html).not.toMatch(/suggested $/i);
  });

  it("explains a window with no complete month (D5)", async () => {
    const drafts = [
      statement(
        "checking",
        CHECKING,
        [["2026-07-05", "CITY GROCERY", "-20.00"]],
        "2026-07-03",
        "2026-07-20",
      ),
    ];
    const { analysis, plan } = await setUp(undefined, {}, drafts);
    const html = text(
      renderToStaticMarkup(
        createElement(SpendingStep, {
          summary: spendingSummary(plan, analysis.rows),
          rows: analysis.rows,
          remember: {},
          onMoveMerchant: noop,
          onFileUncategorized: noop,
          onBack: noop,
          onContinue: noop,
        }),
      ),
    );
    expect(html).toContain("No complete month");
    expect(html).toContain("Partial months aren't averaged: Jul 2026");
  });
});

describe("PlanStep", () => {
  const BIWEEKLY: IncomeDraft = {
    mode: "stated",
    takeHome: "2000",
    cadence: "biweekly",
  };

  it("shows observed and suggested apart, with months, rule, and confidence", async () => {
    const data = await setUp(BIWEEKLY);
    const html = text(planStep(data, BIWEEKLY));
    expect(html).toContain("Based on 3 complete months (Jul–Sep 2026)");
    expect(html).toContain("You spent, average of 3 months $120");
    expect(html).toContain("Suggested $120");
    // A $150 purchase with no category is over 10% of spending (V6).
    expect(html).toContain("Medium confidence");
    expect(html).toContain("has no category, so confidence is at most medium");
    expect(html).toContain("Why this amount");
    // The same charge each month is a fixed recurring amount.
    expect(html).toContain("City Grocery repeats every month");
    expect(html).toContain("Amounts are in US dollars");
    expect(html).toContain("The plan fits within your income");
    expect(html).not.toMatch(/safe to spend|you can afford|recommended/i);
  });

  it("needs an acknowledgment of a shortfall before continuing (D4)", async () => {
    const low: IncomeDraft = {
      mode: "stated",
      takeHome: "200",
      cadence: "monthly",
    };
    const data = await setUp(low);
    let html = planStep(data, low);
    expect(text(html)).toContain("$276 a month more than your income");
    expect(text(html)).toContain(
      "I've seen that this plan is more than my income",
    );
    expect(html).toMatch(
      /<button[^>]*disabled[^>]*>(?:(?!<\/button>).)*Continue to goals/s,
    );

    html = planStep(data, low, acknowledgmentKey(data.plan.validation));
    expect(html).not.toMatch(
      /<button[^>]*disabled[^>]*>(?:(?!<\/button>).)*Continue to goals/s,
    );
  });

  it("offers to save take-home pay as a schedule, off until the details are filled", async () => {
    const data = await setUp(BIWEEKLY);
    const off = text(planStep(data, BIWEEKLY));
    expect(off).toContain("Save as my pay schedule");
    expect(off).not.toContain("Pay schedule name");
    expect(off).not.toContain("Finish the pay schedule details");

    const optedIn: IncomeDraft = {
      ...BIWEEKLY,
      saveAsSchedule: true,
      scheduleName: "",
      anchorDate: "",
    };
    let html = planStep(data, optedIn);
    expect(text(html)).toContain("Pay schedule name");
    expect(text(html)).toContain("A payday");
    expect(text(html)).toContain(
      "Finish the pay schedule details, or leave the pay schedule unsaved.",
    );
    expect(html).toMatch(
      /<button[^>]*disabled[^>]*>(?:(?!<\/button>).)*Continue to goals/s,
    );

    html = planStep(data, {
      ...optedIn,
      scheduleName: "Main job",
      anchorDate: "2026-10-31",
    });
    expect(html).not.toMatch(
      /<button[^>]*disabled[^>]*>(?:(?!<\/button>).)*Continue to goals/s,
    );
  });

  it("hides the pay schedule when income is estimated from the statements", async () => {
    const estimate: IncomeDraft = {
      mode: "estimate",
      takeHome: "",
      cadence: "biweekly",
      saveAsSchedule: true,
    };
    const data = await setUp(estimate);
    const html = text(planStep(data, estimate));
    expect(html).not.toContain("Save as my pay schedule");
    expect(html).not.toContain("Pay schedule name");
  });

  it("lists removed buckets with their spending, and asks for missing amounts", async () => {
    const data = await setUp(BIWEEKLY, {
      removed: ["cat:dining_coffee"],
      added: ["added-1"],
      names: { "added-1": "Pets" },
    });
    const html = text(planStep(data, BIWEEKLY));
    expect(html).toContain("Not in your plan");
    expect(html).toContain("You spent $40 a month on average");
    expect(html).toContain("Add back");
    expect(html).toContain("Enter an amount for every bucket in the plan.");
  });

  it("lists found bills off until ticked, and an unticked bill does not block the plan", async () => {
    const data = await setUp(BIWEEKLY);
    const html = renderToStaticMarkup(
      createElement(PlanStep, {
        plan: data.plan,
        overrides: {},
        onOverridesChange: noop,
        rows: data.analysis.rows,
        remember: {},
        onMoveMerchant: noop,
        income: BIWEEKLY,
        onIncomeChange: noop,
        acknowledged: null,
        onAcknowledge: noop,
        accountName: () => "Everyday checking",
        bills: [
          {
            key: "oak rent:monthly",
            name: "Oak Rent",
            cadence: "monthly",
            amountKind: "fixed",
            amountCents: 145000n,
            rangeCents: null,
            dueDay: 1,
            dueMonth: null,
            categoryKey: "housing",
            essential: true,
            accountId: "account-1",
            paidByCard: false,
            monthlyCents: 145000n,
          },
        ],
        onBack: noop,
        onContinue: noop,
      }),
    );
    expect(text(html)).toContain("Bills we found");
    expect(text(html)).toContain("Oak Rent");
    expect(text(html)).toContain("Charged around the 1st");
    expect(html).not.toMatch(
      /<button[^>]*disabled[^>]*>(?:(?!<\/button>).)*Continue to goals/s,
    );
  });
});

describe("ReviewStep for the import path", () => {
  const props = {
    buckets: [],
    goals: [],
    asOfDate: "2026-10-18",
    onEditBuckets: noop,
    onEditGoals: noop,
    onBack: noop,
    onLaunch: noop,
    launching: false,
  };

  it("shows what will be saved and the choice to use the rows for setup only (D1)", () => {
    const html = text(
      renderToStaticMarkup(
        createElement(ReviewStep, {
          ...props,
          eyebrow: "Import statements",
          statementImport: {
            summary: {
              transactionCount: 312,
              accountCount: 3,
              needsReviewCount: 2,
            },
            keep: true,
            onKeepChange: noop,
          },
        }),
      ),
    );
    expect(html).toContain(
      "312 transactions from 3 accounts will be saved with your plan; the files are not kept.",
    );
    expect(html).toContain("2 you didn't review are saved as needing review.");
    expect(html).toContain("Use them for setup only");
  });

  it("says when a reload cleared the statements, and shows a failed save", () => {
    const html = text(
      renderToStaticMarkup(
        createElement(ReviewStep, {
          ...props,
          statementsCleared: true,
          error:
            "Could not save your plan. Nothing was changed — please try again.",
        }),
      ),
    );
    expect(html).toContain("only the plan will be saved");
    expect(html).toContain("Nothing was changed");
  });
});
