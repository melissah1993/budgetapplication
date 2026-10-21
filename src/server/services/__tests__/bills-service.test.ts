import { describe, expect, it } from "vitest";
import type { FundedBill as BillRecord } from "@/domain/cash-flow/bill-funding";
import { billFormSchema } from "@/lib/validation/bill";
import {
  BillNotFoundError,
  type BillWrite,
  type BillsRepository,
} from "@/server/repositories/bills-repository";
import {
  BillAccountError,
  BillScheduleError,
  BillsService,
} from "@/server/services/bills-service";
import type { FinancialAccountRecord } from "@/types/finance";

const OPEN = "11111111-1111-4111-8111-111111111111";
const CLOSED = "22222222-2222-4222-8222-222222222222";
const BILL = "33333333-3333-4333-8333-333333333333";
const SCHEDULE = "44444444-4444-4444-8444-444444444444";

function account(id: string, closedAt: string | null): FinancialAccountRecord {
  return {
    id,
    name: "Checking",
    accountType: "checking",
    role: "spending",
    institutionName: null,
    maskedIdentifier: null,
    balanceCents: 0n,
    balanceAsOf: null,
    closedAt,
    source: "manual",
  };
}

class FakeBills implements BillsRepository {
  saved: BillWrite[] = [];
  constructor(private readonly rows: BillRecord[] = []) {}
  async countActiveBills() {
    return this.rows.length;
  }
  async listBills() {
    return this.rows;
  }
  async saveBill(_userId: string, input: BillWrite) {
    this.saved.push(input);
    return input.id ?? "new-id";
  }
  async setBillActive() {}
  async deleteBill() {}
}

function service(bills = new FakeBills()) {
  return {
    bills,
    service: new BillsService(
      bills,
      {
        listAccounts: async () => [
          account(OPEN, null),
          account(CLOSED, "2026-09-01T00:00:00Z"),
        ],
      },
      {
        listSchedules: async () => [
          {
            id: SCHEDULE,
            name: "Main job",
            cadence: "biweekly",
            anchorDate: "2026-10-02",
            payDay: null,
            secondPayDay: null,
            weekendRule: "none",
            amountCents: 200_000n,
            isActive: true,
          },
        ],
      },
    ),
  };
}

const form = (input: Record<string, unknown>) =>
  billFormSchema.parse({
    id: null,
    name: "Rent",
    amountKind: "fixed",
    amount: "1500",
    frequency: "monthly",
    dueDay: 1,
    dueMonth: null,
    paymentAccountId: OPEN,
    isEssential: true,
    isAutopay: false,
    strategy: "before_due",
    scheduleId: null,
    ...input,
  });

describe("BillsService.save", () => {
  it("saves a bill paid from an open account", async () => {
    const { bills, service: s } = service();
    await s.save("u", form({}));
    expect(bills.saved[0]).toMatchObject({
      id: null,
      amountCents: 150_000n,
      paymentAccountId: OPEN,
    });
  });

  it("refuses a closed or unknown account", async () => {
    const { service: s } = service();
    await expect(
      s.save("u", form({ paymentAccountId: CLOSED })),
    ).rejects.toBeInstanceOf(BillAccountError);
    await expect(
      s.save("u", form({ paymentAccountId: BILL })),
    ).rejects.toBeInstanceOf(BillAccountError);
  });

  it("saves the funding rule and a pay schedule that is the user's", async () => {
    const { bills, service: s } = service();
    await s.save("u", form({ strategy: "split", scheduleId: SCHEDULE }));
    expect(bills.saved[0]).toMatchObject({
      strategy: "split",
      scheduleId: SCHEDULE,
    });
  });

  it("refuses a pay schedule that isn't the user's", async () => {
    const { service: s } = service();
    await expect(
      s.save("u", form({ scheduleId: BILL })),
    ).rejects.toBeInstanceOf(BillScheduleError);
  });

  it("refuses to edit a bill that isn't there", async () => {
    const { service: s } = service();
    await expect(s.save("u", form({ id: BILL }))).rejects.toBeInstanceOf(
      BillNotFoundError,
    );
  });
});
