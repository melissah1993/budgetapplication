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
  });
});
