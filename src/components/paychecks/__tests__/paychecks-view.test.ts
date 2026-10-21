import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { PaychecksView } from "@/components/paychecks/paychecks-view";
import type { PayScheduleRecord } from "@/domain/paychecks/schedule";
import type { FundedBill } from "@/domain/cash-flow/bill-funding";
import type { PaycheckRecord } from "@/domain/paychecks/received";
import { buildPaychecksViewModel } from "@/features/paychecks";

// The view imports server actions; rendering must not load the server.
vi.mock("@/server/actions/paychecks", () => ({
  savePayScheduleAction: vi.fn(),
  setPayScheduleActiveAction: vi.fn(),
  deletePayScheduleAction: vi.fn(),
  recordPaycheckAction: vi.fn(),
  undoPaycheckAction: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

// Synthetic schedule. 2026-10-19 is a Monday.
const schedule: PayScheduleRecord = {
  id: "b",
  name: "Main job",
  cadence: "biweekly",
  anchorDate: "2026-10-02",
  payDay: null,
  secondPayDay: null,
  weekendRule: "none",
  amountCents: 185_075n,
  isActive: true,
};

const render = (
  records: PayScheduleRecord[],
  paychecks: PaycheckRecord[] = [],
  bills: FundedBill[] = [],
) =>
  renderToStaticMarkup(
    createElement(
      PaychecksView,
      buildPaychecksViewModel(records, "2026-10-19", paychecks, bills),
    ),
  );

describe("PaychecksView", () => {
  it("asks for a schedule when there is none", () => {
    const html = render([]);
    expect(html).toContain("No pay schedule yet");
    expect(html).toContain("Add pay schedule");
    expect(html).not.toContain("Next payday");
  });

  it("shows the next payday as expected pay, never as cash", () => {
    const html = render([schedule]);
    expect(html).toContain("Next payday");
    expect(html).toContain("Fri, Oct 30, 2026");
    expect(html).toContain("$1,850.75 expected from Main job");
    expect(html).toContain("isn&#x27;t counted as cash until it arrives");
  });

  it("lists the schedule with labeled actions and a three-paycheck badge", () => {
    const html = render([schedule]);
    expect(html).toContain("Every two weeks");
    expect(html).toContain("/ paycheck");
    expect(html).toContain(">Edit Main job</span>");
    expect(html).toContain('aria-label="Pause Main job"');
    expect(html).toContain(">Delete Main job</span>");
    expect(html).toContain("Three paychecks in October 2026");
    expect(html).toContain("Three-paycheck month: Main job");
  });

  it("shows upcoming paydays by month and states its assumptions", () => {
    const html = render([schedule]);
    expect(html).toContain("October 2026");
    expect(html).toContain("November 2026");
    expect(html).toContain("December 2026");
    expect(html).toContain("Fri, Nov 13, 2026");
    expect(html).toContain("$3,701.50 expected");
    expect(html).toContain("Assumptions behind these dates");
    expect(html).toContain("Bank holidays aren&#x27;t accounted for");
  });

  it("marks a paused schedule and offers to resume it", () => {
    const html = render([{ ...schedule, isActive: false }]);
    expect(html).toContain("Paused");
    expect(html).toContain('aria-label="Resume Main job"');
    expect(html).toContain("every schedule is paused");
  });

  it("lists recent paydays to mark received or skipped", () => {
    const html = render([schedule]);
    expect(html).toContain("Recent paydays");
    expect(html).toContain("Only received pay can count as cash");
    expect(html).toContain(
      'aria-label="Mark received: Main job, Fri, Oct 16, 2026"',
    );
    expect(html).toContain(
      'aria-label="Mark skipped: Main job, Fri, Oct 2, 2026"',
    );
  });

  it("shows what arrived and offers to undo it", () => {
    const html = render(
      [schedule],
      [
        {
          id: "r",
          scheduleId: "b",
          expectedOn: "2026-10-16",
          expectedAmountCents: 185_075n,
          status: "received",
          receivedOn: "2026-10-15",
          actualAmountCents: 184_250n,
        },
      ],
    );
    expect(html).toContain("Received Thu, Oct 15, 2026");
    expect(html).toContain("$1,842.50");
    expect(html).toContain('aria-label="Undo: Main job, Fri, Oct 16, 2026"');
    expect(html).not.toContain(
      'aria-label="Mark received: Main job, Fri, Oct 16, 2026"',
    );
  });

  it("lists the bills a payday covers and warns when they exceed it", () => {
    const rent: FundedBill = {
      id: "rent",
      name: "Rent",
      frequency: "monthly",
      dueDay: 1,
      dueMonth: null,
      amountCents: 200_000n,
      amountKind: "fixed",
      paymentAccountId: null,
      isEssential: true,
      isAutopay: false,
      isCommitted: true,
      isActive: true,
      strategy: "before_due",
      scheduleId: null,
    };
    const html = render([schedule], [], [rent]);
    expect(html).toContain(
      'aria-label="Bills covered by Main job, Fri, Oct 30, 2026"',
    );
    expect(html).toContain("Rent, due Sun, Nov 1, 2026");
    expect(html).toContain("Bills exceed it by $149.25");
  });
});
