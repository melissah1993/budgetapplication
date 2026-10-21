import { describe, expect, it } from "vitest";
import { suggestPlan } from "@/domain/plan-suggestions/suggest";
import {
  acknowledgmentKey,
  analyzeStatements,
  excludedLines,
  formatMoney,
  formatMonthRange,
  importedBuckets,
  importSummary,
  incomeInput,
  incomeView,
  NO_CHOICES,
  planProblems,
  prepareStatements,
  ruleExplanation,
  spendingSummary,
  takeHomeInvalid,
  type IncomeDraft,
} from "@/features/onboarding";
import { CLASSIFIER, DRAFTS, MONTHS, noneSaved } from "./synthetic-statements";

async function planFor(income: IncomeDraft, overrides = {}) {
  const prepared = await prepareStatements(DRAFTS, noneSaved);
  const analysis = analyzeStatements(prepared, CLASSIFIER, NO_CHOICES);
  const plan = suggestPlan({
    rows: analysis.rows,
    accounts: CLASSIFIER,
    coverage: prepared.coverage,
    overrides,
    income: incomeInput(income),
  });
  return { analysis, plan };
}

const BIWEEKLY_2000: IncomeDraft = {
  mode: "stated",
  takeHome: "2,000",
  cadence: "biweekly",
};

describe("formatting", () => {
  it("formats cents with grouping, whole dollars without decimals", () => {
    expect(formatMoney(123456n)).toBe("$1,234.56");
    expect(formatMoney(4200000n)).toBe("$42,000");
    expect(formatMoney(-15000n)).toBe("-$150");
    expect(formatMoney(5n)).toBe("$0.05");
  });

  it("names a run of months compactly", () => {
    expect(formatMonthRange(MONTHS)).toBe("Jul–Sep 2026");
    expect(formatMonthRange(["2026-02", "2025-12"])).toBe("Dec 2025–Feb 2026");
    expect(formatMonthRange(["2026-08"])).toBe("Aug 2026");
    expect(formatMonthRange([])).toBe("");
  });
});

describe("spendingSummary", () => {
  it("shows history per category and what was left out of spending", async () => {
    const { analysis, plan } = await planFor(BIWEEKLY_2000);
    const summary = spendingSummary(plan, analysis.rows);

    expect(summary.completeMonths).toEqual(MONTHS);
    expect(
      summary.groups.map((g) => [
        g.id,
        g.rows.map((r) => [r.label, r.averageCents]),
      ]),
    ).toEqual([
      ["essentials", [["Groceries", 12000n]]],
      [
        "lifestyle",
        [
          ["Dining & Coffee", 4000n],
          ["Subscriptions", 1549n],
        ],
      ],
    ]);
    expect(summary.savingsAverageCents).toBe(30000n);
    // The $150 purchase in September, averaged over three months.
    expect(summary.uncategorizedAverageCents).toBe(5000n);

    // Each pair counted once; payments are not spending.
    expect(summary.excluded).toEqual({
      transfersCents: 90000n,
      cardPaymentsCents: 150000n,
      toReviewCents: 6000n,
      toReviewCount: 1,
      unconfirmedCashCents: 10000n,
      oneTimeCents: 0n,
      oneTimeCount: 0,
    });
    expect(excludedLines(summary.excluded)).toEqual([
      "$900 moved between your accounts",
      "$1,500 in card payments — the purchases they pay for are counted instead",
      "$60 in 1 item still to review",
      "$100 in cash withdrawals you haven't confirmed",
    ]);
  });
});

describe("suggested plan", () => {
  it("explains each amount by its rule, never as safe or affordable", async () => {
    const { plan } = await planFor(BIWEEKLY_2000);
    const byKey = new Map(plan.categories.map((c) => [c.categoryKey, c]));

    expect(byKey.get("groceries")!.suggestedCents).toBe(12000n);
    expect(ruleExplanation(byKey.get("groceries")!)).toMatch(/rounded up/);
    expect(byKey.get("subscriptions")!.suggestedCents).toBe(1600n);
    expect(ruleExplanation(byKey.get("subscriptions")!)).toMatch(
      /repeats every month/,
    );
    for (const category of plan.categories) {
      const text = ruleExplanation(category) ?? "";
      expect(text).not.toMatch(/you can afford|safe to spend|recommended/i);
    }
  });

  it("compares the plan with stated pay, two paychecks a month for biweekly", async () => {
    const { plan } = await planFor(BIWEEKLY_2000);
    const view = incomeView(plan.validation);
    expect(view.status).toBe("fits");
    expect(view.lines).toEqual([
      { label: "Monthly income", value: "$4,000" },
      { label: "In the plan", value: "$476" },
      { label: "Not yet assigned", value: "$3,524" },
    ]);
    expect(view.message).toMatch(/third paycheck/);
    expect(acknowledgmentKey(plan.validation)).toBeNull();
    expect(planProblems(plan, null)).toEqual([]);
  });

  it("shows a shortfall in dollars and asks for an acknowledgment of that shortfall", async () => {
    const { plan } = await planFor({
      mode: "stated",
      takeHome: "200",
      cadence: "monthly",
    });
    const view = incomeView(plan.validation);
    expect(view.status).toBe("shortfall");
    expect(view.message).toContain("$276 a month more than your income");
    expect(view.needsAcknowledgment).toBe(true);

    const key = acknowledgmentKey(plan.validation)!;
    expect(planProblems(plan, null)).toEqual(["acknowledgment"]);
    expect(planProblems(plan, key)).toEqual([]);

    // A different shortfall asks again.
    const { plan: lower } = await planFor({
      mode: "stated",
      takeHome: "100",
      cadence: "monthly",
    });
    expect(incomeView(lower.validation).status).toBe("critical");
    expect(planProblems(lower, key)).toEqual(["acknowledgment"]);
  });

  it("estimates income from pay in the statements when none is entered", async () => {
    const { plan } = await planFor({
      mode: "stated",
      takeHome: "",
      cadence: "biweekly",
    });
    expect(plan.validation).toMatchObject({
      status: "run",
      baselineSource: "lowest_observed_month",
      baselineCents: 400000n,
    });
    expect(incomeView(plan.validation).message).toMatch(/estimate/i);
    expect(takeHomeInvalid({ ...BIWEEKLY_2000, takeHome: "2.345" })).toBe(true);
  });

  it("needs an amount for every bucket the user added", async () => {
    const { plan } = await planFor(BIWEEKLY_2000, {
      added: ["added-1"],
      names: { "added-1": "Pets" },
    });
    expect(planProblems(plan, null)).toEqual(["missing_amounts"]);
    expect(planProblems(plan, null, true)).toEqual([
      "missing_amounts",
      "pay_schedule",
    ]);
  });

  it("hands approved buckets to setup in whole dollars, with their categories", async () => {
    const { analysis, plan } = await planFor(BIWEEKLY_2000, {
      removed: ["cat:subscriptions"],
    });
    expect(importedBuckets(plan)).toEqual([
      {
        id: "imported-cat-groceries",
        name: "Groceries",
        monthlyTarget: 120,
        type: "essential",
        limitMode: "none",
        categoryKeys: ["groceries"],
      },
      {
        id: "imported-cat-dining_coffee",
        name: "Dining & Coffee",
        monthlyTarget: 40,
        type: "discretionary",
        limitMode: "soft",
        categoryKeys: ["dining_coffee"],
      },
      {
        id: "imported-cat-savings",
        name: "Savings",
        monthlyTarget: 300,
        type: "savings",
        limitMode: "none",
        categoryKeys: ["savings"],
      },
    ]);
    expect(importSummary(analysis)).toEqual({
      transactionCount: analysis.rows.length,
      accountCount: 3,
      needsReviewCount: 2,
    });
  });
});
