import { describe, expect, it } from "vitest";
import {
  billFieldErrors,
  billFormSchema,
  type BillFormInput,
} from "@/lib/validation/bill";

const ACCOUNT = "11111111-1111-4111-8111-111111111111";

const base: BillFormInput = {
  id: null,
  name: "  Rent ",
  amountKind: "fixed",
  amount: "1,500",
  frequency: "monthly",
  dueDay: 1,
  dueMonth: 4,
  paymentAccountId: ACCOUNT,
  isEssential: true,
  isAutopay: true,
  strategy: "before_due",
  scheduleId: null,
};

function errors(input: Partial<BillFormInput>) {
  const result = billFormSchema.safeParse({ ...base, ...input });
  return result.success ? {} : billFieldErrors(result.error);
}

describe("billFormSchema", () => {
  it("reads a monthly bill and drops the month it doesn't use", () => {
    expect(billFormSchema.parse(base)).toEqual({
      id: null,
      name: "Rent",
      amountKind: "fixed",
      amount: 150_000n,
      frequency: "monthly",
      dueDay: 1,
      dueMonth: null,
      paymentAccountId: ACCOUNT,
      isEssential: true,
      isAutopay: true,
      strategy: "before_due",
      scheduleId: null,
    });
  });

  it("keeps the month for quarterly and annual bills", () => {
    expect(
      billFormSchema.parse({ ...base, frequency: "annual", dueMonth: 3 }),
    ).toMatchObject({ frequency: "annual", dueMonth: 3 });
    expect(errors({ frequency: "quarterly", dueMonth: null })).toEqual({
      dueMonth: "Choose a month it's due.",
    });
  });

  it("needs the account it's paid from", () => {
    expect(errors({ paymentAccountId: null })).toEqual({
      paymentAccountId: "Choose the account it's paid from.",
    });
  });

  it("refuses an empty, zero, or inexact amount", () => {
    const message = "Enter the amount, such as 1250 or 89.99.";
    expect(errors({ amount: "" })).toEqual({ amount: message });
    expect(errors({ amount: "0.00" })).toEqual({ amount: message });
    expect(errors({ amount: "9.999" })).toEqual({ amount: message });
  });

  it("refuses a day or month that doesn't exist", () => {
    expect(errors({ dueDay: 32 })).toEqual({
      dueDay: "Choose the day it's due.",
    });
    expect(errors({ frequency: "annual", dueMonth: 13 })).toEqual({
      dueMonth: "Choose a month it's due.",
    });
  });

  it("needs a name", () => {
    expect(errors({ name: " " })).toEqual({
      name: "Enter a name, such as Rent.",
    });
  });
});
