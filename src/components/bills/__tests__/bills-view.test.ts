import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { BillsView } from "@/components/bills/bills-view";
import type { FundedBill as BillRecord } from "@/domain/cash-flow/bill-funding";
import type { PayScheduleRecord } from "@/domain/paychecks/schedule";
import { buildBillsViewModel } from "@/features/bills";
import type { FinancialAccountRecord } from "@/types/finance";

// The view imports server actions; rendering must not load the server.
vi.mock("@/server/actions/bills", () => ({
  saveBillAction: vi.fn(),
  setBillActiveAction: vi.fn(),
  deleteBillAction: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

// Synthetic data. 2026-10-20 is a Tuesday.
const checking: FinancialAccountRecord = {
  id: "acct",
  name: "Everyday checking",
  accountType: "checking",
  role: "spending",
  institutionName: null,
  maskedIdentifier: "1234",
  balanceCents: 100_000n,
  balanceAsOf: null,
  closedAt: null,
  source: "manual",
};

const electric: BillRecord = {
  id: "power",
  name: "Electric",
  frequency: "monthly",
  dueDay: 28,
  dueMonth: null,
  amountCents: 12_000n,
  amountKind: "variable",
  paymentAccountId: "acct",
  isEssential: true,
  isAutopay: true,
  isCommitted: true,
  isActive: true,
  strategy: "before_due",
  scheduleId: null,
};

const schedule: PayScheduleRecord = {
  id: "s",
  name: "Main job",
  cadence: "biweekly",
  anchorDate: "2026-10-30",
  payDay: null,
  secondPayDay: null,
  weekendRule: "none",
  amountCents: 200_000n,
  isActive: true,
};

const render = (
  bills: BillRecord[],
  schedules: PayScheduleRecord[] = [schedule],
) =>
  renderToStaticMarkup(
    createElement(
      BillsView,
      buildBillsViewModel(
        { bills, accounts: [checking], schedules },
        "2026-10-20",
      ),
    ),
  );

describe("BillsView", () => {
  it("asks for bills when there are none", () => {
    const html = render([]);
    expect(html).toContain("No bills yet");
    expect(html).toContain("Add bill");
    expect(html).not.toContain("Due before your next payday");
  });

  it("lists what's due before the next payday, marking estimates", () => {
    const html = render([electric]);
    expect(html).toContain("Due before your next payday");
    expect(html).toContain("$120.00 due by Fri, Oct 30, 2026");
    expect(html).toContain("Wed, Oct 28, 2026");
    expect(html).toContain("$120.00 (estimate)");
  });

  it("points to pay schedules when there's no payday", () => {
    const html = render([electric], []);
    expect(html).toContain('href="/paychecks"');
    expect(html).toContain("pay schedule");
  });

  it("shows autopay and funding as separate badges, with labeled actions", () => {
    const html = render([electric]);
    expect(html).toContain("Autopay on");
    // The first payday is Oct 30, after Oct 28: nothing covers it.
    expect(html).toContain("No payday in the five weeks before it&#x27;s due");
    expect(html).toContain("From the last payday before it&#x27;s due");
    expect(html).toContain("Estimate");
    expect(html).toContain("Paid from Everyday checking •••• 1234");
    expect(html).toContain(">Edit Electric</span>");
    expect(html).toContain('aria-label="Pause Electric"');
    expect(html).toContain(">Delete Electric</span>");
    expect(html).toContain("Assumptions behind these dates");
  });

  it("marks a paused bill and offers to resume it", () => {
    const html = render([{ ...electric, isActive: false }]);
    expect(html).toContain("Paused");
    expect(html).toContain('aria-label="Resume Electric"');
    expect(html).toContain("Nothing is due before Fri, Oct 30, 2026");
  });
});
