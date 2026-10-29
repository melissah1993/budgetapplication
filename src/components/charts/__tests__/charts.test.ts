import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CashFlowForecastChart } from "@/components/charts/cash-flow-forecast-chart";
import {
  FlowTooltipContent,
  IncomeExpenseChart,
} from "@/components/charts/income-expense-chart";
import {
  SpendingDonutChart,
  SpendingTooltipContent,
} from "@/components/charts/spending-donut-chart";
import styles from "@/components/charts/charts.module.css";

function expectClippedTable(html: string) {
  expect(html).toContain(`<div class="${styles.srOnly}"><table`);
  expect(html).not.toContain(`<table class="${styles.srOnly}"`);
}

const dining = {
  id: "dining",
  name: "Dining",
  amount: "$20.00",
  percentLabel: "66.67%",
  percent: 66.67,
  href: "/transactions?month=2026-10&bucket=dining",
};

describe("dashboard charts", () => {
  it("draws no forecast when there is no series", () => {
    const html = renderToStaticMarkup(
      createElement(CashFlowForecastChart, { series: null }),
    );
    expect(html).toContain("Not available yet");
    expect(html).not.toContain("<polyline");
    expect(html).not.toContain("$");
  });

  it("labels a supplied forecast as a projection", () => {
    const html = renderToStaticMarkup(
      createElement(CashFlowForecastChart, {
        series: [
          { label: "Nov 1", amount: "$10.00", share: 40 },
          { label: "Nov 15", amount: "$4.00", share: 10 },
        ],
      }),
    );
    expect(html).toContain("<polyline");
    expect(html).toContain("Projected amount");
    expectClippedTable(html);
    expect(html).toContain("$10.00");
    expect(html).toContain("Nov 15");
  });

  it("lists category name, amount, and share outside the graphic", () => {
    const html = renderToStaticMarkup(
      createElement(SpendingDonutChart, {
        summary: "Spending by category, $30.00 actual.",
        slices: [
          dining,
          {
            id: "none",
            name: "Uncategorized",
            amount: "$10.00",
            percentLabel: "33.33%",
            percent: 33.33,
            href: "/transactions?month=2026-10&bucket=none",
          },
        ],
      }),
    );
    expect(html).toContain("Dining");
    expect(html).toContain("$20.00");
    expect(html).toContain("66.67%");
    expect(html).toContain("Uncategorized");
    expect(html).toContain(
      'href="/transactions?month=2026-10&amp;bucket=none"',
    );
    expect(html).toContain("recharts");
    expectClippedTable(html);
  });

  it("labels a category hover as actual dollars, not the slice angle", () => {
    const html = renderToStaticMarkup(
      createElement(SpendingTooltipContent, {
        active: true,
        payload: [{ payload: dining }],
      }),
    );
    expect(html).toContain("Dining");
    expect(html).toContain("$20.00");
    expect(html).toContain("66.67%");
    expect(html).toContain("Actual");
  });

  it("summarizes a negative net in text", () => {
    const html = renderToStaticMarkup(
      createElement(IncomeExpenseChart, {
        summary: "Oct: income $10.00, spending $40.00, net -$30.00",
        months: [
          {
            key: "2026-10",
            label: "Oct",
            income: "$10.00",
            spending: "$40.00",
            net: "-$30.00",
            incomeShare: 25,
            spendingShare: 100,
          },
        ],
      }),
    );
    expect(html).toContain("-$30.00");
    expect(html).toContain("Income");
    expect(html).toContain("Spending");
    expect(html).toContain("<table");
    expect(html).toContain("Net, under each month");
    expectClippedTable(html);
    expect(html).not.toContain(">25<");
    expect(html).not.toContain(">100<");
  });

  it("labels an income hover with actual dollars and the net", () => {
    const html = renderToStaticMarkup(
      createElement(FlowTooltipContent, {
        active: true,
        payload: [
          {
            payload: {
              key: "2026-10",
              label: "Oct",
              income: "$10.00",
              spending: "$40.00",
              net: "-$30.00",
              incomeShare: 25,
              spendingShare: 100,
            },
          },
        ],
      }),
    );
    expect(html).toContain("Actual");
    expect(html).toContain("$10.00");
    expect(html).toContain("$40.00");
    expect(html).toContain("-$30.00");
    expect(html).not.toContain("25");
    expect(html).not.toContain("100");
  });
});
