import { describe, expect, it } from "vitest";
import {
  payScheduleFieldErrors,
  payScheduleFormSchema,
  type PayScheduleFormInput,
} from "@/lib/validation/pay-schedule";

const base: PayScheduleFormInput = {
  id: null,
  name: "  Main job ",
  cadence: "biweekly",
  amount: "1,850.75",
  anchorDate: "2026-10-23",
  payDay: 15,
  secondPayDay: 31,
  weekendRule: "previous_business_day",
};

function errors(input: Partial<PayScheduleFormInput>) {
  const result = payScheduleFormSchema.safeParse({ ...base, ...input });
  if (result.success) return {};
  return payScheduleFieldErrors(result.error);
}

describe("payScheduleFormSchema", () => {
  it("reads a biweekly schedule and drops the fields it doesn't use", () => {
    const result = payScheduleFormSchema.parse(base);
    expect(result).toEqual({
      id: null,
      name: "Main job",
      cadence: "biweekly",
      amount: 185_075n,
      anchorDate: "2026-10-23",
      payDay: null,
      secondPayDay: null,
      weekendRule: "none",
    });
  });

  it("reads a semimonthly schedule", () => {
    const result = payScheduleFormSchema.parse({
      ...base,
      cadence: "semimonthly",
      payDay: 1,
      secondPayDay: 15,
    });
    expect(result).toMatchObject({
      anchorDate: null,
      payDay: 1,
      secondPayDay: 15,
      weekendRule: "previous_business_day",
    });
  });

  it("reads a monthly schedule, keeping only one day", () => {
    const result = payScheduleFormSchema.parse({
      ...base,
      cadence: "monthly",
      payDay: 31,
    });
    expect(result).toMatchObject({ payDay: 31, secondPayDay: null });
  });

  it("needs a payday for biweekly pay, and a real one", () => {
    expect(errors({ anchorDate: null })).toEqual({
      anchorDate: "Enter the date of a payday.",
    });
    expect(errors({ anchorDate: "2026-02-30" })).toEqual({
      anchorDate: "Enter a real date.",
    });
  });

  it("needs the second semimonthly payday after the first", () => {
    expect(
      errors({ cadence: "semimonthly", payDay: 15, secondPayDay: 15 }),
    ).toEqual({ secondPayDay: "Choose a day after the first payday." });
    expect(
      errors({ cadence: "semimonthly", payDay: 29, secondPayDay: 31 }),
    ).toEqual({ payDay: "Choose a day from 1 to 28." });
    expect(
      errors({ cadence: "semimonthly", payDay: 1, secondPayDay: null }),
    ).toEqual({ secondPayDay: "Choose the second day you're paid." });
  });

  it("needs a day for monthly pay", () => {
    expect(errors({ cadence: "monthly", payDay: null })).toEqual({
      payDay: "Choose the day you're paid.",
    });
  });

  it("refuses an empty, zero, or inexact amount", () => {
    const message = "Enter the amount you take home, such as 1850.75.";
    expect(errors({ amount: "" })).toEqual({ amount: message });
    expect(errors({ amount: "0" })).toEqual({ amount: message });
    expect(errors({ amount: "12.345" })).toEqual({ amount: message });
    expect(errors({ amount: "-50" })).toEqual({ amount: message });
    expect(errors({ amount: "1000000.01" })).toEqual({
      amount: "That amount is larger than Mission Control supports.",
    });
  });

  it("needs a name", () => {
    expect(errors({ name: "   " })).toEqual({
      name: "Enter a name, such as the employer.",
    });
  });

  it("refuses a cadence it can't project", () => {
    expect(
      errors({ cadence: "irregular" as PayScheduleFormInput["cadence"] }),
    ).toEqual({ cadence: "Choose how often you're paid." });
  });
});
