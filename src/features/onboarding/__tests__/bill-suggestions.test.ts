import { describe, expect, it } from "vitest";
import {
  ACCOUNTS,
  CHECKING,
  pipeline,
  row,
} from "@/domain/plan-suggestions/__tests__/fixtures";
import { suggestBills } from "@/domain/plan-suggestions/suggest-bills";
import { approvedBillForms } from "@/features/onboarding/bill-suggestions";

describe("approvedBillForms", () => {
  const suggestions = suggestBills({
    rows: pipeline(
      ["07", "08", "09"].map((month) =>
        row(CHECKING, `2026-${month}-01`, "outflow", "1450", "OAK RENT"),
      ),
    ),
    accounts: ACCOUNTS,
    coverageMonths: 3,
  });

  it("B9: nothing ticked saves no bill", () => {
    expect(approvedBillForms(suggestions, {})).toEqual([]);
    const key = suggestions[0]!.key;
    expect(
      approvedBillForms(suggestions, {
        [key]: { approved: false, dueDay: 1, essential: true },
      }),
    ).toEqual([]);
  });

  it("a ticked bill is ready to save, with the due day the user chose", () => {
    const bill = suggestions[0]!;
    expect(
      approvedBillForms(suggestions, {
        [bill.key]: { approved: true, dueDay: 3, essential: false },
      }),
    ).toEqual([
      {
        id: null,
        name: "Oak Rent",
        amountKind: "fixed",
        amount: "1450",
        frequency: "monthly",
        dueDay: 3,
        dueMonth: null,
        paymentAccountId: CHECKING.id,
        isEssential: false,
        isAutopay: false,
        strategy: "before_due",
        scheduleId: null,
      },
    ]);
  });
});
