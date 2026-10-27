import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { calculateBudgetRemaining } from "@/domain/budgets/calculate-budget-remaining";
import { DashboardView } from "@/components/dashboard/dashboard-view";
import type { SafeToSpendAssessment } from "@/domain/cash-flow/safe-to-spend-readiness";
import { buildDashboardViewModel } from "@/features/dashboard";
import type { BudgetSpendEntry } from "@/types/finance";

const DINING = "22222222-2222-2222-2222-222222222222";

/** Renders the dashboard as a brand-new onboarded user sees it. */
function render(
  spendEntries: BudgetSpendEntry[] = [],
  safeToSpend: SafeToSpendAssessment = {
    status: "unavailable",
    missing: ["spendable_account", "upcoming_paycheck", "recurring_bills"],
  },
): string {
  const model = buildDashboardViewModel({
    setupIncomplete: false,
    safeToSpend,
    budget: calculateBudgetRemaining({
      periodId: "11111111-1111-1111-1111-111111111111",
      targets: [
        {
          bucketId: DINING,
          bucketType: "discretionary",
          name: "Dining",
          plannedCents: 30_000n,
        },
      ],
      spendEntries,
    }),
    goals: [],
  });
  return renderToStaticMarkup(createElement(DashboardView, model));
}

describe("DashboardView", () => {
  it("never says 'remaining' while the period has no transactions", () => {
    const html = render();

    expect(html).toContain("Monthly planned allocation");
    expect(html).toContain("$300.00 planned");
    expect(html.toLowerCase()).not.toContain("remaining");
    expect(html).not.toContain(" left");
  });

  it("shows no safe-to-spend amount without accounts, paychecks, and bills", () => {
    const html = render();

    expect(html).toContain("Not enough data yet");
    expect(html).toContain("Your recurring bills");
    expect(html).not.toContain("until your next paycheck");
    // The only dollar figures on the page belong to the plan.
    expect(html.match(/\$[\d,]+\.\d{2}/g)).toEqual(["$300.00", "$300.00"]);
  });

  it("withholds the amount once every input is on file", () => {
    const html = render([], { status: "withheld" });

    expect(html).toContain("Inputs on file");
    expect(html).toContain("No amount is shown until");
    expect(html).not.toContain("Not enough data yet");
    expect(html.match(/\$[\d,]+\.\d{2}/g)).toEqual(["$300.00", "$300.00"]);
  });

  it("shows remaining once spending has been recorded", () => {
    const html = render([
      {
        bucketId: DINING,
        amountCents: 12_000n,
        transactionType: "purchase",
        status: "settled",
      },
    ]);

    expect(html).toContain("Discretionary budget remaining: $180.00");
    expect(html).toContain("$180.00 left");
    expect(html).toContain("Within plan");
    expect(html).toContain("$120.00 actual");
  });

  it("says the discretionary plan is over instead of a negative remaining", () => {
    const html = render([
      {
        bucketId: DINING,
        amountCents: 50_000n,
        transactionType: "purchase",
        status: "settled",
      },
    ]);

    expect(html).toContain("Discretionary budget: $200.00 over");
    expect(html).not.toContain("remaining: -");
  });

  it("does not present a transfer as income or spending", () => {
    const html = renderToStaticMarkup(
      createElement(DashboardView, {
        ...buildDashboardViewModel({
          setupIncomplete: false,
          safeToSpend: {
            status: "unavailable",
            missing: ["spendable_account"],
          },
          budget: calculateBudgetRemaining({
            periodId: "11111111-1111-1111-1111-111111111111",
            targets: [
              {
                bucketId: DINING,
                bucketType: "discretionary",
                name: "Dining",
                plannedCents: 30_000n,
              },
            ],
            spendEntries: [],
          }),
          goals: [],
          activity: {
            reportingMonth: "2026-10",
            currentMonth: "2026-10",
            span: { first: "2026-10-01", last: "2026-10-02" },
            buckets: [{ id: DINING, name: "Dining" }],
            months: [
              {
                month: "2026-10",
                truncated: false,
                transactions: [
                  {
                    id: "transfer",
                    transactionType: "transfer_out",
                    amountCents: 25_000n,
                    occurredAt: "2026-10-02",
                    accountId: "account",
                    bucketId: null,
                    status: "settled",
                  },
                ],
              },
            ],
          },
        }),
      }),
    );

    expect(html).toContain("No income recorded for this month.");
    expect(html).toContain("No spending recorded for this month.");
    expect(html).toContain("not counted as income or spending");
    expect(html).not.toContain("$250.00");
    expect(html.toLowerCase()).not.toContain("remaining");
  });

  it("shows previous and next month only as links that go somewhere", () => {
    const html = renderToStaticMarkup(
      createElement(DashboardView, {
        ...buildDashboardViewModel({
          setupIncomplete: false,
          safeToSpend: { status: "unavailable", missing: [] },
          budget: null,
          goals: [],
          activity: {
            reportingMonth: "2026-09",
            currentMonth: "2026-10",
            span: { first: "2026-08-01", last: "2026-10-01" },
            buckets: [],
            months: [],
          },
        }),
      }),
    );

    expect(html).toContain("September 2026");
    expect(html).toContain('href="/dashboard?month=2026-08"');
    expect(html).toMatch(/href="\/dashboard"/);
    expect(html).toContain("Previous month");
    expect(html).toContain("Next month");
    expect(html).toContain(
      "Changing the reporting month does not change the plan.",
    );
    expect(html).not.toContain("Import");
    expect(html.toLowerCase()).not.toContain("remaining");
  });
});
