import { describe, expect, it } from "vitest";
import { summarizeAccounts } from "@/domain/accounts/account-roles";
import {
  accountRoleOptions,
  buildAccountsViewModel,
  emptyAccountForm,
  groupLabelFor,
} from "@/features/accounts";
import type { FinancialAccountRecord } from "@/types/finance";

function account(
  overrides: Partial<FinancialAccountRecord> = {},
): FinancialAccountRecord {
  return {
    id: "a",
    name: "Everyday checking",
    accountType: "checking",
    role: "spending",
    institutionName: "Example Bank",
    maskedIdentifier: "1234",
    balanceCents: 150_050n,
    balanceAsOf: "2026-10-15T12:00:00.000Z",
    closedAt: null,
    source: "manual",
    ...overrides,
  };
}

function model(accounts: FinancialAccountRecord[]) {
  return buildAccountsViewModel({
    groups: summarizeAccounts(accounts),
    closed: accounts.filter((entry) => entry.closedAt !== null),
  });
}

describe("buildAccountsViewModel", () => {
  it("shows an account with only its last four digits and a dated balance", () => {
    const [group] = model([account()]).groups;

    expect(group).toMatchObject({
      label: "Spendable cash",
      description: "Checking and cash. Counts toward Safe to Spend.",
      totalLabel: "$1,500.50",
    });
    expect(group?.accounts[0]).toMatchObject({
      name: "Everyday checking",
      typeLabel: "Checking",
      roleLabel: "Spending",
      institution: "Example Bank",
      masked: "•••• 1234",
      balanceLabel: "$1,500.50",
      balanceDateLabel: "Balance as of Oct 15, 2026",
    });
  });

  it("reads a debt as an amount owed, for the account and the group", () => {
    const [group] = model([
      account({
        accountType: "credit_card",
        role: "debt",
        balanceCents: 340_000n,
      }),
    ]).groups;

    expect(group?.label).toBe("Debts");
    expect(group?.description).toContain(
      "Available credit is never counted as cash",
    );
    expect(group?.totalLabel).toBe("$3,400.00 owed");
    expect(group?.accounts[0]?.balanceLabel).toBe("$3,400.00 owed");
  });

  it("says when a balance was never confirmed", () => {
    const [group] = model([account({ balanceAsOf: null })]).groups;
    expect(group?.accounts[0]?.balanceDateLabel).toBe(
      "Balance not confirmed yet",
    );
  });

  it("prefills the edit form, keeping a negative balance's sign", () => {
    const [group] = model([account({ balanceCents: -4_025n })]).groups;
    expect(group?.accounts[0]?.form).toEqual({
      id: "a",
      name: "Everyday checking",
      accountType: "checking",
      role: "spending",
      institutionName: "Example Bank",
      lastFour: "1234",
      balance: "-40.25",
    });
  });

  it("lists closed accounts with the date they closed", () => {
    expect(
      model([account({ id: "x", closedAt: "2026-09-01T10:00:00.000Z" })]),
    ).toEqual({
      groups: [],
      closed: [
        {
          id: "x",
          name: "Everyday checking",
          typeLabel: "Checking",
          closedOn: "Sep 1, 2026",
        },
      ],
    });
  });
});

describe("account form helpers", () => {
  it("offers only roles that fit the type", () => {
    expect(
      accountRoleOptions("credit_card").map((option) => option.value),
    ).toEqual(["debt"]);
    expect(
      accountRoleOptions("checking").map((option) => option.label),
    ).toEqual([
      "Spending",
      "Bills",
      "Reserve",
      "Emergency savings",
      "External bill pay",
    ]);
  });

  it("explains where an account will show up", () => {
    expect(groupLabelFor("checking", "emergency")).toBe("Protected savings");
    expect(groupLabelFor("savings", "reserve")).toBe("Other cash and savings");
  });

  it("starts a new account as everyday checking with no balance typed", () => {
    expect(emptyAccountForm()).toMatchObject({
      id: null,
      accountType: "checking",
      role: "spending",
      balance: "",
    });
  });
});
