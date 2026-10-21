import { describe, expect, it } from "vitest";
import { payScheduleFormSchema } from "@/lib/validation/pay-schedule";
import {
  payScheduleOptIn,
  type IncomeDraft,
} from "@/features/onboarding/import-session";

const stated = (overrides: Partial<IncomeDraft> = {}): IncomeDraft => ({
  mode: "stated",
  takeHome: "300",
  cadence: "biweekly",
  saveAsSchedule: true,
  scheduleName: "Main job",
  anchorDate: "2026-10-31",
  ...overrides,
});

describe("payScheduleOptIn", () => {
  it("saves nothing until the user asks, and never from an estimate", () => {
    expect(payScheduleOptIn(stated({ saveAsSchedule: false })).status).toBe(
      "off",
    );
    expect(payScheduleOptIn(stated({ saveAsSchedule: undefined })).status).toBe(
      "off",
    );
    expect(
      payScheduleOptIn(stated({ mode: "estimate", saveAsSchedule: true }))
        .status,
    ).toBe("off");
  });

  it("is a biweekly schedule the Paychecks form would accept", () => {
    const optIn = payScheduleOptIn(stated({ scheduleName: "  Main job " }));
    expect(optIn.status).toBe("ready");
    if (optIn.status !== "ready") return;
    expect(payScheduleFormSchema.parse(optIn.input)).toEqual({
      id: null,
      name: "Main job",
      cadence: "biweekly",
      amount: 30000n,
      anchorDate: "2026-10-31",
      payDay: null,
      secondPayDay: null,
      weekendRule: "none",
    });
  });

  it("needs a name and a real payday before it can be saved", () => {
    const missing = payScheduleOptIn(
      stated({ scheduleName: "  ", anchorDate: "" }),
    );
    expect(missing.status).toBe("incomplete");
    if (missing.status !== "incomplete") return;
    expect(missing.errors.name).toMatch(/name/i);
    expect(missing.errors.anchorDate).toBe("Enter the date of a payday.");

    const impossible = payScheduleOptIn(stated({ anchorDate: "2026-02-30" }));
    expect(impossible.status).toBe("incomplete");
    if (impossible.status !== "incomplete") return;
    expect(impossible.errors.anchorDate).toBe("Enter a real date.");
  });

  it("reads semimonthly and monthly pay the way Paychecks does", () => {
    const twice = payScheduleOptIn(
      stated({
        cadence: "semimonthly",
        scheduleName: "Side work",
        payDay: 1,
        secondPayDay: 15,
        weekendRule: "none",
      }),
    );
    expect(twice.status).toBe("ready");
    if (twice.status !== "ready") return;
    expect(payScheduleFormSchema.parse(twice.input)).toMatchObject({
      cadence: "semimonthly",
      payDay: 1,
      secondPayDay: 15,
      anchorDate: null,
      weekendRule: "none",
    });

    const monthly = payScheduleOptIn(
      stated({
        cadence: "monthly",
        scheduleName: "Pension",
        payDay: undefined,
        weekendRule: "next_business_day",
      }),
    );
    expect(monthly.status).toBe("ready");
    if (monthly.status !== "ready") return;
    expect(payScheduleFormSchema.parse(monthly.input)).toMatchObject({
      cadence: "monthly",
      payDay: 15,
      secondPayDay: null,
      weekendRule: "next_business_day",
    });
  });

  it("refuses a second payday on or before the first", () => {
    const optIn = payScheduleOptIn(
      stated({
        cadence: "semimonthly",
        payDay: 15,
        secondPayDay: 15,
      }),
    );
    expect(optIn.status).toBe("incomplete");
    if (optIn.status !== "incomplete") return;
    expect(optIn.errors.secondPayDay).toBe(
      "Choose a day after the first payday.",
    );
  });

  it("refuses a blank or zero take-home once saving is asked for", () => {
    expect(payScheduleOptIn(stated({ takeHome: "" })).status).toBe(
      "incomplete",
    );
    expect(payScheduleOptIn(stated({ takeHome: "0" })).status).toBe(
      "incomplete",
    );
  });
});
