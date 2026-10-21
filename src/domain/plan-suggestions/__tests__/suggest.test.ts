import { describe, expect, it } from "vitest";
import {
  approvedBuckets,
  categorySuggestionKey,
  mergeSuggestions,
  removeSuggestion,
  splitSuggestion,
  suggestPlan,
  type PlanOverrides,
  type SuggestPlanInput,
} from "@/domain/plan-suggestions/suggest";
import {
  ACCOUNTS,
  CARD,
  CHECKING,
  RESERVE,
  pipeline,
  quarter,
  row,
} from "./fixtures";

// A synthetic quarter: Jul–Sep 2026, every account fully covered.

const groceries = () => [
  row(CHECKING, "2026-07-11", "outflow", "412.30", "CITY GROCERY"),
  row(CHECKING, "2026-08-11", "outflow", "388.10", "CITY GROCERY"),
  row(CHECKING, "2026-09-11", "outflow", "455.60", "CITY GROCERY"),
];
const dining = () => [
  row(CHECKING, "2026-07-14", "outflow", "210", "HARBOR BISTRO"),
  row(CHECKING, "2026-08-14", "outflow", "95", "HARBOR BISTRO"),
  row(CHECKING, "2026-09-03", "outflow", "240", "HARBOR BISTRO"),
];
const streaming = () => [
  row(CHECKING, "2026-07-08", "outflow", "15.49", "NETFLIX.COM"),
  row(CHECKING, "2026-08-08", "outflow", "15.49", "NETFLIX.COM"),
  row(CHECKING, "2026-09-08", "outflow", "15.49", "NETFLIX.COM"),
];

function plan(
  rows: ReturnType<typeof row>[],
  extra: Partial<SuggestPlanInput> = {},
) {
  return suggestPlan({
    rows: pipeline(rows),
    accounts: ACCOUNTS,
    coverage: quarter(CHECKING),
    ...extra,
  });
}

function category(result: ReturnType<typeof suggestPlan>, key: string) {
  return result.categories.find((c) => c.categoryKey === key);
}

describe("suggested amounts (§6.6)", () => {
  it("T14: groceries take the higher of median and mean, rounded up to $5, with high confidence", () => {
    const groceriesPlan = category(plan(groceries()), "groceries");
    expect(groceriesPlan).toMatchObject({
      observed: { medianCents: 41230n, meanCents: 41866n, spreadBp: 1637 },
      suggestedCents: 42000n,
      rule: "essential_variable",
      confidence: "high",
    });
  });

  it("T15: dining takes the median to the nearest $5, with medium confidence for its spread", () => {
    expect(category(plan(dining()), "dining_coffee")).toMatchObject({
      observed: { medianCents: 21000n, spreadBp: 6904 },
      suggestedCents: 21000n,
      rule: "discretionary_median",
      confidence: "medium",
    });
  });

  it("T16: a steady monthly charge uses the charge itself, rounded up to the dollar", () => {
    expect(category(plan(streaming()), "subscriptions")).toMatchObject({
      suggestedCents: 1600n,
      rule: "fixed_recurring",
      confidence: "high",
      series: expect.objectContaining({ cadence: "monthly" }),
    });
  });

  it("T17: an annual charge becomes a monthly sinking fund", () => {
    const result = suggestPlan({
      rows: pipeline([
        row(
          CHECKING,
          "2025-08-20",
          "outflow",
          "120",
          "CLOUD STORAGE SUBSCRIPTION",
        ),
        row(
          CHECKING,
          "2026-08-20",
          "outflow",
          "120",
          "CLOUD STORAGE SUBSCRIPTION",
        ),
      ]),
      accounts: ACCOUNTS,
      coverage: [
        { accountId: CHECKING.id, start: "2025-08-01", end: "2026-09-30" },
      ],
    });
    expect(category(result, "subscriptions")).toMatchObject({
      suggestedCents: 1000n,
      rule: "sinking_fund",
    });
  });

  it("T18: a one-time TV is set aside and the suggestion comes from the usual months", () => {
    const tv = row(CHECKING, "2026-08-14", "outflow", "1200", "CITY OUTLET TV");
    const base = [
      row(CHECKING, "2026-07-05", "outflow", "150", "CORNER BOOKSHOP"),
      row(CHECKING, "2026-08-02", "outflow", "140", "CORNER BOOKSHOP"),
      row(CHECKING, "2026-09-09", "outflow", "160", "CORNER BOOKSHOP"),
    ];
    const without = plan([...base, tv]);
    expect(without.oneTimeItems).toEqual([
      expect.objectContaining({ key: tv.key, included: false }),
    ]);
    expect(category(without, "shopping")?.suggestedCents).toBe(15000n);

    const withTv = plan([...base, tv], {
      overrides: { includeOneTime: [tv.key] },
    });
    expect(category(withTv, "shopping")).toMatchObject({
      suggestedCents: 16000n, // median of 150, 1340, 160 is 160 → $160
      confidence: "low",
    });
  });

  it("a category whose only purchase was set aside reads $0 a month, not missing", () => {
    const tv = row(CHECKING, "2026-08-14", "outflow", "1200", "CITY OUTLET TV");
    const result = plan([...groceries(), tv]);
    expect(result.oneTimeItems).toEqual([
      expect.objectContaining({ key: tv.key, categoryKey: "shopping" }),
    ]);
    expect(category(result, "shopping")).toMatchObject({
      observed: { medianCents: 0n, meanCents: 0n },
      suggestedCents: 0n,
      rule: "discretionary_median",
    });
    // Counting it back in gives the usual figures.
    const counted = plan([...groceries(), tv], {
      overrides: { includeOneTime: [tv.key] },
    });
    expect(category(counted, "shopping")?.observed?.meanCents).toBe(40000n);
  });

  it("T20: with no complete month, categories are shown but nothing is suggested", () => {
    const result = suggestPlan({
      rows: pipeline(dining().slice(0, 1)),
      accounts: ACCOUNTS,
      coverage: [
        { accountId: CHECKING.id, start: "2026-07-03", end: "2026-07-20" },
      ],
    });
    expect(result.completeMonths).toEqual([]);
    expect(category(result, "dining_coffee")).toMatchObject({
      observed: null,
      suggestedCents: null,
      confidence: null,
    });
    expect(result.buckets[0]).toMatchObject({ amountCents: null });
    expect(approvedBuckets(result)).toEqual([]);
  });

  it("T22: savings drawn down suggests $0 and says how much was drawn", () => {
    const rows = ["07", "08", "09"].flatMap((month) => [
      row(RESERVE, `2026-${month}-03`, "outflow", "300", "TRANSFER TO 1234"),
      row(CHECKING, `2026-${month}-03`, "inflow", "300", "TRANSFER FROM 5678"),
    ]);
    const result = suggestPlan({
      rows: pipeline(rows),
      accounts: ACCOUNTS,
      coverage: quarter(CHECKING, RESERVE),
    });
    expect(category(result, "savings")).toMatchObject({
      suggestedCents: 0n,
      rule: "savings_median",
    });
    expect(result.warnings).toContainEqual({
      code: "savings_drawdown",
      monthlyCents: 30000n,
    });
  });

  it("T8: a card payment without its card caps confidence at medium", () => {
    const result = plan([
      ...groceries(),
      row(CHECKING, "2026-08-20", "outflow", "500", "OTHERBANK EPAYMENT"),
    ]);
    expect(category(result, "groceries")?.confidence).toBe("medium");
    expect(result.warnings).toContainEqual({
      code: "card_spending_not_visible",
    });
  });

  it("caps confidence when uncategorized spending passes 10%, and reports its share", () => {
    const result = plan([
      ...groceries(),
      row(CHECKING, "2026-08-21", "outflow", "300", "ZQXJ HOLDINGS"),
    ]);
    expect(result.uncategorizedShareBp).toBeGreaterThan(1000);
    expect(category(result, "groceries")?.confidence).toBe("medium");
    expect(result.uncategorizedAverageCents).toBe(10000n);
  });

  it("reports credit reliance when card purchases outran payments", () => {
    const rows = ["07", "08", "09"].flatMap((month) => [
      row(CARD, `2026-${month}-10`, "outflow", "400", "CITY GROCERY"),
      row(CARD, `2026-${month}-25`, "inflow", "250", "PAYMENT THANK YOU"),
    ]);
    const result = suggestPlan({
      rows: pipeline(rows),
      accounts: ACCOUNTS,
      coverage: quarter(CARD),
    });
    expect(result.warnings).toContainEqual({
      code: "relied_on_credit",
      monthlyCents: 15000n,
    });
  });
});

describe("income validation (§6.7)", () => {
  it("T21: biweekly take-home of $2,000 is a $4,000 baseline; a $4,150 plan is $150 short", () => {
    const result = plan([], {
      overrides: {
        added: ["new:rent"],
        names: { "new:rent": "Rent" },
        types: { "new:rent": "essential" },
        amounts: { "new:rent": 415000n },
      },
      income: { kind: "stated", takeHomeCents: 200000n, cadence: "biweekly" },
    });
    expect(result.validation).toEqual({
      status: "run",
      baselineCents: 400000n,
      baselineSource: "stated_biweekly",
      extraPaychecksPerYear: 2,
      totalPlannedCents: 415000n,
      unallocatedCents: -15000n,
      shortfallCents: 15000n,
      requiredCostsExceedIncome: true,
      requiredCostsCents: 415000n,
      needsAcknowledgment: true,
    });
  });

  it("T13 / V2: a mortgage counts toward required costs", () => {
    const rows = ["07", "08", "09"].map((month) =>
      row(CHECKING, `2026-${month}-01`, "outflow", "1650", "MORTGAGE PMT"),
    );
    const result = plan(rows, {
      income: { kind: "stated", takeHomeCents: 150000n, cadence: "monthly" },
    });
    expect(category(result, "housing")).toMatchObject({
      suggestedCents: 165000n,
      rule: "fixed_recurring",
    });
    expect(result.validation).toMatchObject({
      requiredCostsCents: 165000n,
      requiredCostsExceedIncome: true,
    });
  });

  it("V2: an approved essential bill replaces that category's estimate", () => {
    const rows = ["07", "08", "09"].map((month) =>
      row(CHECKING, `2026-${month}-01`, "outflow", "1650", "MORTGAGE PMT"),
    );
    const result = plan(rows, {
      income: { kind: "stated", takeHomeCents: 150000n, cadence: "monthly" },
      approvedBillCosts: [{ categoryKey: "housing", monthlyCents: 140000n }],
    });
    expect(result.validation).toMatchObject({
      totalPlannedCents: 165000n,
      requiredCostsCents: 140000n,
      requiredCostsExceedIncome: false,
    });
  });

  it("estimates from the lowest complete month of pay when none is stated", () => {
    const pay = (date: string) =>
      row(CHECKING, date, "inflow", "2000", "SYNTHETIC CO PAYROLL");
    const result = plan(
      [
        pay("2026-07-03"),
        pay("2026-07-17"),
        pay("2026-07-31"),
        pay("2026-08-14"),
        pay("2026-08-28"),
        pay("2026-09-11"),
        pay("2026-09-25"),
        ...groceries(),
      ],
      { income: { kind: "estimate_from_statements" } },
    );
    expect(result.validation).toMatchObject({
      status: "run",
      baselineSource: "lowest_observed_month",
      baselineCents: 400000n,
      totalPlannedCents: 42000n,
      unallocatedCents: 358000n,
      shortfallCents: null,
      needsAcknowledgment: false,
    });
  });

  it("V7: with no income known, validation is not run", () => {
    expect(plan(groceries()).validation).toEqual({
      status: "not_run",
      missing: "income",
    });
  });
});

describe("edits as overrides (§6.8)", () => {
  const rows = () => [...groceries(), ...dining()];

  it("T23: merging groceries and dining gives one $630 bucket; splitting restores both", () => {
    const before = plan(rows());
    const merged: PlanOverrides = mergeSuggestions(
      before,
      {},
      categorySuggestionKey("groceries"),
      categorySuggestionKey("dining_coffee"),
    );
    const after = plan(rows(), { overrides: merged });
    expect(after.buckets).toEqual([
      expect.objectContaining({
        key: "cat:groceries",
        name: "Groceries & Dining & Coffee",
        bucketType: "essential",
        categoryKeys: ["groceries", "dining_coffee"],
        amountCents: 63000n,
        amountSetByUser: false,
        confidence: "medium",
      }),
    ]);

    const split = splitSuggestion(
      merged,
      ["dining_coffee"],
      categorySuggestionKey("dining_coffee"),
    );
    expect(
      plan(rows(), { overrides: split }).buckets.map((b) => [
        b.key,
        b.amountCents,
      ]),
    ).toEqual([
      ["cat:groceries", 42000n],
      ["cat:dining_coffee", 21000n],
    ]);
  });

  it("merging a bucket whose amount the user set keeps the displayed total", () => {
    const overrides: PlanOverrides = {
      amounts: { "cat:dining_coffee": 15000n },
    };
    const before = plan(rows(), { overrides });
    const merged = mergeSuggestions(
      before,
      overrides,
      "cat:groceries",
      "cat:dining_coffee",
    );
    expect(merged.amounts).toEqual({ "cat:groceries": 57000n });
    expect(plan(rows(), { overrides: merged }).buckets[0]).toMatchObject({
      amountCents: 57000n,
      amountSetByUser: true,
    });
  });

  it("T24: a user-set amount stays when a recategorization changes what was observed", () => {
    const stray = row(CHECKING, "2026-08-22", "outflow", "40", "ZQXJ HOLDINGS");
    const overrides = { amounts: { "cat:dining_coffee": 15000n } };
    const before = plan([...dining(), stray], { overrides });
    const after = suggestPlan({
      rows: pipeline([...dining(), stray], {
        sessionEdits: new Map([
          [
            stray.key,
            {
              kind: "category" as const,
              categoryKey: "dining_coffee" as const,
            },
          ],
        ]),
      }),
      accounts: ACCOUNTS,
      coverage: quarter(CHECKING),
      overrides,
    });
    const diningBefore = before.buckets.find(
      (b) => b.key === "cat:dining_coffee",
    )!;
    const diningAfter = after.buckets.find(
      (b) => b.key === "cat:dining_coffee",
    )!;
    expect(diningAfter.observedAverageCents).not.toBe(
      diningBefore.observedAverageCents,
    );
    expect(diningAfter.amountCents).toBe(15000n);
    expect(diningAfter.amountSetByUser).toBe(true);
  });

  it("a removed bucket leaves the plan but stays visible with its spending", () => {
    const result = plan(rows(), {
      overrides: removeSuggestion({}, "cat:dining_coffee"),
    });
    expect(result.buckets.map((b) => b.key)).toEqual(["cat:groceries"]);
    expect(result.notInPlan).toEqual([
      expect.objectContaining({
        key: "cat:dining_coffee",
        observedAverageCents: 18166n,
      }),
    ]);
    expect(approvedBuckets(result).map((b) => b.key)).toEqual([
      "cat:groceries",
    ]);
  });

  it("approved buckets carry cents and a starting limit", () => {
    expect(approvedBuckets(plan(rows()))).toEqual([
      {
        key: "cat:groceries",
        name: "Groceries",
        bucketType: "essential",
        monthlyTargetCents: 42000n,
        limitMode: "none",
      },
      {
        key: "cat:dining_coffee",
        name: "Dining & Coffee",
        bucketType: "discretionary",
        monthlyTargetCents: 21000n,
        limitMode: "soft",
      },
    ]);
  });

  it("T25: the same input gives the same plan", () => {
    const all = [...groceries(), ...dining(), ...streaming()];
    expect(plan(all)).toEqual(plan(all));
  });
});
