import { describe, expect, it } from "vitest";
import type { PayScheduleRecord } from "@/domain/paychecks/schedule";
import { payScheduleFormSchema } from "@/lib/validation/pay-schedule";
import {
  PayScheduleNotFoundError,
  type PayScheduleWrite,
  type PaychecksRepository,
} from "@/server/repositories/paychecks-repository";
import {
  PayScheduleDateError,
  PaySchedulesService,
} from "@/server/services/pay-schedules-service";

const TODAY = "2026-10-19";
const ID = "11111111-1111-4111-8111-111111111111";

class FakeRepository implements Pick<
  PaychecksRepository,
  "listSchedules" | "saveSchedule" | "setScheduleActive" | "deleteSchedule"
> {
  saved: PayScheduleWrite[] = [];
  constructor(private readonly rows: PayScheduleRecord[] = []) {}
  async listSchedules() {
    return this.rows;
  }
  async saveSchedule(_userId: string, input: PayScheduleWrite) {
    this.saved.push(input);
    return input.id ?? "new-id";
  }
  async setScheduleActive() {}
  async deleteSchedule() {}
}

const monthlyRow: PayScheduleRecord = {
  id: ID,
  name: "Main job",
  cadence: "monthly",
  anchorDate: "2026-03-02",
  payDay: 1,
  secondPayDay: null,
  weekendRule: "previous_business_day",
  amountCents: 300_000n,
  isActive: true,
};

const form = (input: Record<string, unknown>) =>
  payScheduleFormSchema.parse({
    id: null,
    name: "Main job",
    cadence: "biweekly",
    amount: "1850",
    anchorDate: "2026-10-23",
    payDay: null,
    secondPayDay: null,
    weekendRule: "none",
    ...input,
  });

describe("PaySchedulesService.save", () => {
  it("keeps the payday given for biweekly pay", async () => {
    const repo = new FakeRepository();
    await new PaySchedulesService(repo).save("u", form({}), TODAY);
    expect(repo.saved[0]).toMatchObject({
      id: null,
      cadence: "biweekly",
      anchorDate: "2026-10-23",
      amountCents: 185_000n,
    });
  });

  it("refuses a biweekly payday more than a year from today", async () => {
    const service = new PaySchedulesService(new FakeRepository());
    await expect(
      service.save("u", form({ anchorDate: "2027-10-21" }), TODAY),
    ).rejects.toBeInstanceOf(PayScheduleDateError);
    await expect(
      service.save("u", form({ anchorDate: "2025-10-17" }), TODAY),
    ).rejects.toBeInstanceOf(PayScheduleDateError);
  });

  it("starts a new monthly schedule today", async () => {
    const repo = new FakeRepository();
    await new PaySchedulesService(repo).save(
      "u",
      form({ cadence: "monthly", payDay: 15, weekendRule: "none" }),
      TODAY,
    );
    expect(repo.saved[0]).toMatchObject({ anchorDate: TODAY, payDay: 15 });
  });

  it("keeps an edited monthly schedule's earlier start", async () => {
    const repo = new FakeRepository([monthlyRow]);
    await new PaySchedulesService(repo).save(
      "u",
      form({ id: ID, cadence: "semimonthly", payDay: 1, secondPayDay: 15 }),
      TODAY,
    );
    expect(repo.saved[0]).toMatchObject({
      id: ID,
      anchorDate: "2026-03-02",
      cadence: "semimonthly",
    });
  });

  it("refuses to edit a schedule that isn't there", async () => {
    await expect(
      new PaySchedulesService(new FakeRepository()).save(
        "u",
        form({ id: ID }),
        TODAY,
      ),
    ).rejects.toBeInstanceOf(PayScheduleNotFoundError);
  });
});
