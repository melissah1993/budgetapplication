import { describe, expect, it } from "vitest";
import type { PayScheduleRecord } from "@/domain/paychecks/schedule";
import { paycheckOutcomeSchema } from "@/lib/validation/paycheck";
import {
  PayScheduleNotFoundError,
  type PaycheckWrite,
  type PaychecksRepository,
} from "@/server/repositories/paychecks-repository";
import {
  PaycheckDateError,
  PaychecksService,
} from "@/server/services/paychecks-service";

// Synthetic schedule: every two weeks from Fri, Oct 2, 2026.
const SCHEDULE = "11111111-1111-4111-8111-111111111111";
const TODAY = "2026-10-20";

const schedule: PayScheduleRecord = {
  id: SCHEDULE,
  name: "Main job",
  cadence: "biweekly",
  anchorDate: "2026-10-02",
  payDay: null,
  secondPayDay: null,
  weekendRule: "none",
  amountCents: 185_075n,
  isActive: true,
};

class FakeRepo implements Pick<
  PaychecksRepository,
  "listSchedules" | "savePaycheck" | "deletePaycheck"
> {
  saved: PaycheckWrite[] = [];
  deleted: [string, string][] = [];
  constructor(private readonly schedules: PayScheduleRecord[] = [schedule]) {}
  async listSchedules() {
    return this.schedules;
  }
  async savePaycheck(_userId: string, input: PaycheckWrite) {
    this.saved.push(input);
  }
  async deletePaycheck(
    _userId: string,
    scheduleId: string,
    expectedOn: string,
  ) {
    this.deleted.push([scheduleId, expectedOn]);
  }
}

const outcome = (input: Record<string, unknown>) =>
  paycheckOutcomeSchema.parse({
    scheduleId: SCHEDULE,
    expectedOn: "2026-10-16",
    outcome: "received",
    receivedOn: "2026-10-16",
    amount: "1,842.50",
    ...input,
  });

describe("PaychecksService.record", () => {
  it("records a received payday with what arrived", async () => {
    const repo = new FakeRepo();
    await new PaychecksService(repo).record("u", outcome({}), TODAY);
    expect(repo.saved).toEqual([
      {
        scheduleId: SCHEDULE,
        expectedOn: "2026-10-16",
        expectedAmountCents: 185_075n,
        isThirdPaycheck: false,
        status: "received",
        receivedOn: "2026-10-16",
        actualAmountCents: 184_250n,
      },
    ]);
  });

  it("records a skipped payday with no date or amount", async () => {
    const repo = new FakeRepo();
    await new PaychecksService(repo).record(
      "u",
      outcome({ outcome: "skipped", receivedOn: null, amount: null }),
      TODAY,
    );
    expect(repo.saved[0]).toMatchObject({
      status: "skipped",
      receivedOn: null,
      actualAmountCents: null,
    });
  });

  it("flags the third payday of a three-paycheck month", async () => {
    const repo = new FakeRepo();
    // Oct 2, 16, 30: the 30th is the third.
    await new PaychecksService(repo).record(
      "u",
      outcome({ expectedOn: "2026-10-30", receivedOn: "2026-10-28" }),
      "2026-10-28",
    );
    expect(repo.saved[0]!.isThirdPaycheck).toBe(true);
  });

  it("refuses a date that isn't a payday on the schedule", async () => {
    await expect(
      new PaychecksService(new FakeRepo()).record(
        "u",
        outcome({ expectedOn: "2026-10-15", receivedOn: "2026-10-15" }),
        TODAY,
      ),
    ).rejects.toMatchObject({ field: "expectedOn" });
  });

  it("refuses paydays too far back or ahead", async () => {
    const service = new PaychecksService(new FakeRepo());
    await expect(
      service.record("u", outcome({ expectedOn: "2026-11-13" }), TODAY),
    ).rejects.toBeInstanceOf(PaycheckDateError);
    await expect(
      service.record(
        "u",
        outcome({ expectedOn: "2026-10-16", receivedOn: "2026-10-16" }),
        "2026-12-01",
      ),
    ).rejects.toBeInstanceOf(PaycheckDateError);
  });

  it("refuses money that arrived in the future or long before payday", async () => {
    const service = new PaychecksService(new FakeRepo());
    await expect(
      service.record("u", outcome({ receivedOn: "2026-10-21" }), TODAY),
    ).rejects.toMatchObject({ field: "receivedOn" });
    await expect(
      service.record("u", outcome({ receivedOn: "2026-10-08" }), TODAY),
    ).rejects.toMatchObject({ field: "receivedOn" });
  });

  it("refuses a paused or unknown schedule", async () => {
    await expect(
      new PaychecksService(
        new FakeRepo([{ ...schedule, isActive: false }]),
      ).record("u", outcome({}), TODAY),
    ).rejects.toBeInstanceOf(PayScheduleNotFoundError);
    await expect(
      new PaychecksService(new FakeRepo([])).record("u", outcome({}), TODAY),
    ).rejects.toBeInstanceOf(PayScheduleNotFoundError);
  });

  it("undoes a record so the payday is expected again", async () => {
    const repo = new FakeRepo();
    await new PaychecksService(repo).undo("u", SCHEDULE, "2026-10-16");
    expect(repo.deleted).toEqual([[SCHEDULE, "2026-10-16"]]);
  });
});

describe("paycheckOutcomeSchema", () => {
  const base = {
    scheduleId: SCHEDULE,
    expectedOn: "2026-10-16",
    outcome: "received" as const,
    receivedOn: "2026-10-16",
    amount: "1842.50",
  };

  it("needs a date and an amount for received pay", () => {
    const result = paycheckOutcomeSchema.safeParse({
      ...base,
      receivedOn: null,
      amount: "0",
    });
    expect(result.success).toBe(false);
    expect(result.error!.issues.map((i) => i.path[0]).sort()).toEqual([
      "amount",
      "receivedOn",
    ]);
  });

  it("refuses an inexact amount and an impossible date", () => {
    expect(
      paycheckOutcomeSchema.safeParse({ ...base, amount: "1842.505" }).success,
    ).toBe(false);
    expect(
      paycheckOutcomeSchema.safeParse({ ...base, receivedOn: "2026-02-30" })
        .success,
    ).toBe(false);
  });

  it("ignores a date and amount sent with a skipped payday", () => {
    expect(
      paycheckOutcomeSchema.parse({ ...base, outcome: "skipped" }),
    ).toMatchObject({ receivedOn: null, amountCents: null });
  });
});
