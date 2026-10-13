import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { BudgetsView } from "@/components/budgets/budgets-view";
import { buildBudgetsViewModel } from "@/features/budgets";
import type { BudgetPlan } from "@/types/finance";

// The view imports server actions; rendering it must not load the server.
vi.mock("@/server/actions/budgets", () => ({
  saveBucketAction: vi.fn(),
  archiveBucketAction: vi.fn(),
  restoreBucketAction: vi.fn(),
}));

/** Synthetic plan; amounts are illustrative only. */
const plan: BudgetPlan = {
  monthStartsOn: "2026-10-01",
  buckets: [
    {
      id: "b-groceries",
      name: "Groceries",
      bucketType: "essential",
      plannedCents: 65_000n,
      capType: "soft",
      fundedGoal: null,
    },
    {
      id: "b-travel",
      name: "Travel",
      bucketType: "savings",
      plannedCents: 20_000n,
      capType: "none",
      fundedGoal: { id: "g-trip", name: "Trip" },
    },
  ],
  totalPlannedCents: 85_000n,
  archived: [],
};

function render(overrides: Partial<BudgetPlan> = {}): string {
  return renderToStaticMarkup(
    createElement(
      BudgetsView,
      buildBudgetsViewModel({ ...plan, ...overrides }),
    ),
  );
}

describe("BudgetsView", () => {
  it("shows each bucket with its planned amount, limit, and funded goal", () => {
    const html = render();

    expect(html).toContain("October 2026");
    expect(html).toContain("$850.00");
    expect(html).toContain("Groceries");
    expect(html).toContain("$650.00");
    expect(html).toContain("Essential");
    expect(html).toContain("Soft limit");
    expect(html).toContain("Funds Trip");
  });

  it("reports planned amounts only — no spent or remaining figures", () => {
    const text = render().toLowerCase();

    expect(text).toContain("planned / mo");
    expect(text).not.toContain("remaining");
    expect(text).not.toMatch(/\bleft\b/);
    expect(text).not.toMatch(/\$[\d,.]+ spent/);
  });

  it("offers edit and archive for every bucket, and no delete", () => {
    const html = render();

    // Primer names an icon button through its tooltip (aria-labelledby).
    for (const name of [
      "Edit Groceries",
      "Archive Groceries",
      "Edit Travel",
      "Archive Travel",
    ]) {
      expect(html).toContain(`>${name}</span>`);
    }
    expect(html.match(/aria-labelledby="[^"]+"/g)?.length).toBeGreaterThan(4);
    expect(html.toLowerCase()).not.toContain("delete");
  });

  it("has one page heading and a heading per group", () => {
    const html = render();

    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).toMatch(/<h2[^>]*>Spending/);
    expect(html).toMatch(/<h2[^>]*>Savings/);
  });

  it("shows an empty state with a way to add the first bucket", () => {
    const html = render({ buckets: [], totalPlannedCents: 0n });

    expect(html).toContain("No buckets in your plan");
    expect(html.match(/Add bucket/g)?.length).toBeGreaterThanOrEqual(2);
  });

  it("lists archived buckets separately with a restore control", () => {
    const html = render({
      archived: [
        {
          id: "b-old",
          name: "Old hobby",
          bucketType: "discretionary",
          archivedAt: "2026-09-20T15:04:05.000Z",
        },
      ],
    });

    expect(html).toContain("Archived buckets (1)");
    expect(html).toContain("Archived Sep 20, 2026");
    expect(html).toContain('aria-label="Restore Old hobby"');
  });

  it("hides the archived section when nothing is archived", () => {
    expect(render()).not.toContain("Archived buckets");
  });
});
