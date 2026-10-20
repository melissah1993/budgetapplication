import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { GoalsView } from "@/components/goals/goals-view";
import { buildGoalsViewModel } from "@/features/goals";
import type { BudgetPlan, GoalSummary } from "@/types/finance";

// The view imports server actions; rendering it must not load the server.
vi.mock("@/server/actions/goals", () => ({
  saveGoalAction: vi.fn(),
  setGoalStatusAction: vi.fn(),
}));

const TRAVEL_BUCKET = "33333333-3333-4333-8333-333333333333";

/** Synthetic data; amounts are illustrative only. */
const plan: BudgetPlan = {
  monthStartsOn: "2026-10-01",
  buckets: [
    {
      id: TRAVEL_BUCKET,
      name: "Travel",
      bucketType: "savings",
      plannedCents: 20_000n,
      capType: "none",
      fundedGoal: { id: "g-trip", name: "Trip" },
    },
  ],
  totalPlannedCents: 20_000n,
  archived: [],
};

const trip: GoalSummary = {
  id: "g-trip",
  name: "Trip",
  goalType: "travel",
  amounts: { kind: "savings", targetCents: 200_000n, fundedCents: 50_000n },
  status: "active",
  priority: 2,
  targetDate: "2027-09-01",
  fundingBuckets: [
    {
      bucketId: TRAVEL_BUCKET,
      bucketName: "Travel",
      bucketType: "savings",
      recurringCommittedCents: 20_000n,
    },
  ],
  forecast: {
    status: "available",
    trajectory: {
      status: "on_track",
      projectedCompletionDate: "2027-06-13",
      monthsRemaining: 8,
      remainingCents: 150_000n,
      recurringCommittedCents: 20_000n,
      assumptions: ["This is a linear projection, not a guarantee."],
    },
  },
  requiredMonthly: {
    status: "required",
    requiredMonthlyCents: 13_637n,
    months: 11,
    remainingCents: 150_000n,
  },
};

const card: GoalSummary = {
  id: "g-card",
  name: "Pay Off Card",
  goalType: "debt_payoff",
  amounts: { kind: "debt", startingBalanceCents: 340_000n, paidDownCents: 0n },
  status: "active",
  priority: 1,
  targetDate: null,
  fundingBuckets: [],
  forecast: { status: "unavailable", reason: "debt_requires_rate_history" },
  requiredMonthly: null,
};

function render(goals: GoalSummary[]): string {
  return renderToStaticMarkup(
    createElement(GoalsView, buildGoalsViewModel(goals, plan)),
  );
}

describe("GoalsView", () => {
  it("shows a funded goal with its bucket, monthly amount, and labeled projection", () => {
    const html = render([trip]);

    expect(html).toContain("Trip");
    expect(html).toContain("$500.00 / $2,000.00");
    expect(html).toContain("Funded by Travel · $200.00 / mo");
    expect(html).toContain("Projected completion Jun 13, 2027.");
    expect(html).toContain("On track");
    expect(html).toContain("Projection");
    expect(html).toContain("Assumptions behind this projection");
    expect(html).toContain("This is a linear projection, not a guarantee.");
    expect(html).toContain(
      "To reach the target date: $136.37 / mo for 11 months. Its bucket gives $200.00 / mo now.",
    );
  });

  it("shows a debt goal as a starting balance with no forecast or progress bar", () => {
    const html = render([card]);

    expect(html).toContain("Starting balance $3,400.00");
    expect(html).toContain(
      "Forecast unavailable — debt projections require APR history.",
    );
    expect(html).toContain("No funding source");
    expect(html).not.toContain("Projected completion");
    expect(html).not.toContain('role="progressbar"');
    // "Target" is a savings word; a debt goal has a balance, not a target amount.
    expect(html).not.toMatch(/\$[\d,.]+ \/ \$3,400\.00/);
  });

  it("offers edit, pause, complete, and archive for an open goal, and no delete", () => {
    const html = render([trip]);

    for (const label of [
      "Edit Trip",
      "Pause Trip",
      "Mark Trip complete",
      "Archive Trip",
    ]) {
      expect(html).toContain(`aria-label="${label}"`);
    }
    expect(html.toLowerCase()).not.toContain("delete");
  });

  it("offers resume instead of pause for a paused goal", () => {
    const html = render([
      {
        ...trip,
        status: "paused",
        forecast: { status: "unavailable", reason: "paused" },
      },
    ]);

    expect(html).toContain('aria-label="Resume Trip"');
    expect(html).not.toContain('aria-label="Pause Trip"');
    expect(html).toContain("Paused");
    expect(html).not.toContain("On track");
  });

  it("has one page heading and a heading per goal", () => {
    const html = render([trip, card]);

    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html.match(/<h2/g)).toHaveLength(2);
  });

  it("shows an empty state with a way to add the first goal", () => {
    const html = render([]);

    expect(html).toContain("No active goals");
    expect(html.match(/Add goal/g)?.length).toBeGreaterThanOrEqual(2);
  });

  it("lists completed and archived goals separately with a way back", () => {
    const html = render([
      {
        ...trip,
        id: "g-done",
        name: "New laptop",
        status: "completed",
        forecast: { status: "unavailable", reason: "not_active" },
      },
      {
        ...trip,
        id: "g-dropped",
        name: "Boat",
        status: "cancelled",
        forecast: { status: "unavailable", reason: "not_active" },
      },
    ]);

    expect(html).toContain("Completed goals (1)");
    expect(html).toContain("Archived goals (1)");
    expect(html).toContain('aria-label="Reactivate New laptop"');
    expect(html).toContain('aria-label="Reactivate Boat"');
    expect(html).toContain("No active goals");
  });
});
