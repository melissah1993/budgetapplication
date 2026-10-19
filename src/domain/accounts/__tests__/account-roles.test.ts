import { describe, expect, it } from "vitest";
import {
  accountGroup,
  accountRoleFitsType,
  defaultRoleForType,
  isLiabilityType,
  roleAfterTypeChange,
  rolesForType,
  summarizeAccounts,
} from "@/domain/accounts/account-roles";
import { isSpendableAccount } from "@/domain/cash-flow/safe-to-spend";
import type {
  AccountRole,
  AccountType,
  FinancialAccountRecord,
} from "@/types/finance";

/** Synthetic account; amounts are illustrative only. */
function account(
  overrides: Partial<FinancialAccountRecord> = {},
): FinancialAccountRecord {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    name: "Everyday checking",
    accountType: "checking",
    role: "spending",
    institutionName: null,
    maskedIdentifier: null,
    balanceCents: 150_000n,
    balanceAsOf: "2026-10-15T12:00:00.000Z",
    closedAt: null,
    source: "manual",
    ...overrides,
  };
}

const TYPES: AccountType[] = [
  "checking",
  "savings",
  "hysa",
  "credit_card",
  "loan",
  "mortgage",
  "investment",
  "retirement",
  "cash",
  "other",
];

describe("account roles", () => {
  it.each(["credit_card", "loan", "mortgage"] as const)(
    "a %s is a debt and can only have the debt role",
    (type) => {
      expect(isLiabilityType(type)).toBe(true);
      expect(rolesForType(type)).toEqual(["debt"]);
    },
  );

  it.each(["investment", "retirement"] as const)(
    "a %s can only have the investment role",
    (type) => {
      expect(rolesForType(type)).toEqual(["investment"]);
    },
  );

  it.each(["checking", "savings", "hysa", "cash"] as const)(
    "a %s can have any cash role but not debt or investment",
    (type) => {
      expect(rolesForType(type)).toEqual([
        "spending",
        "bills",
        "reserve",
        "emergency",
        "external_bill_pay",
      ]);
      expect(accountRoleFitsType("debt", type)).toBe(false);
    },
  );

  it("lets an 'other' account have any role", () => {
    expect(rolesForType("other")).toHaveLength(7);
  });

  it.each(TYPES)("the default role for %s fits it", (type) => {
    expect(accountRoleFitsType(defaultRoleForType(type), type)).toBe(true);
  });

  it("starts savings as a reserve and checking as spending", () => {
    expect(defaultRoleForType("savings")).toBe("reserve");
    expect(defaultRoleForType("hysa")).toBe("reserve");
    expect(defaultRoleForType("checking")).toBe("spending");
  });
});

describe("roleAfterTypeChange", () => {
  it("follows the type until the user picks a role", () => {
    // A new account starts as Checking / Spending; Savings makes it Reserve.
    expect(roleAfterTypeChange("spending", false, "savings")).toBe("reserve");
    expect(roleAfterTypeChange("reserve", false, "credit_card")).toBe("debt");
    expect(roleAfterTypeChange("debt", false, "checking")).toBe("spending");
  });

  it("keeps a chosen role while it fits, and resets it when it does not", () => {
    expect(roleAfterTypeChange("bills", true, "savings")).toBe("bills");
    expect(roleAfterTypeChange("emergency", true, "hysa")).toBe("emergency");
    expect(roleAfterTypeChange("emergency", true, "loan")).toBe("debt");
  });
});

describe("accountGroup", () => {
  it.each<[string, Partial<FinancialAccountRecord>, string]>([
    ["checking for spending", {}, "spendable"],
    ["cash", { accountType: "cash" }, "spendable"],
    [
      "checking marked as emergency savings",
      { role: "emergency" },
      "protected",
    ],
    [
      "a savings reserve",
      { accountType: "savings", role: "reserve" },
      "other_cash",
    ],
    ["a credit card", { accountType: "credit_card", role: "debt" }, "debt"],
    ["a mortgage", { accountType: "mortgage", role: "debt" }, "debt"],
    [
      "a retirement account",
      { accountType: "retirement", role: "investment" },
      "investment",
    ],
  ])("puts %s in %s", (_label, overrides, group) => {
    expect(accountGroup(account(overrides))).toBe(group);
  });

  it("agrees with Safe to Spend about what is spendable", () => {
    const roles: AccountRole[] = [
      "spending",
      "bills",
      "reserve",
      "emergency",
      "external_bill_pay",
    ];
    for (const accountType of [
      "checking",
      "savings",
      "hysa",
      "cash",
    ] as const) {
      for (const role of roles) {
        const record = account({ accountType, role });
        const spendable = isSpendableAccount({
          accountId: record.id,
          accountType,
          balanceCents: record.balanceCents,
          isEmergencySavings: role === "emergency",
        });
        expect(accountGroup(record) === "spendable").toBe(spendable);
      }
    }
  });
});

describe("summarizeAccounts", () => {
  const accounts = [
    account({ id: "a", balanceCents: 150_000n }),
    account({ id: "b", accountType: "cash", balanceCents: 2_500n }),
    account({ id: "c", role: "emergency", balanceCents: 900_000n }),
    account({
      id: "d",
      accountType: "credit_card",
      role: "debt",
      balanceCents: 340_000n,
    }),
    account({
      id: "e",
      accountType: "checking",
      balanceCents: 99_999n,
      closedAt: "2026-09-01T00:00:00.000Z",
    }),
  ];

  it("totals each group on its own and skips closed accounts", () => {
    expect(
      summarizeAccounts(accounts).map((group) => [
        group.group,
        group.accounts.map((entry) => entry.id),
        group.totalCents,
      ]),
    ).toEqual([
      ["spendable", ["a", "b"], 152_500n],
      ["protected", ["c"], 900_000n],
      ["debt", ["d"], 340_000n],
    ]);
  });

  it("never nets what is owed against what is held", () => {
    const totals = summarizeAccounts(accounts).map((group) => group.totalCents);
    expect(totals).not.toContain(152_500n + 900_000n - 340_000n);
    expect(totals.every((total) => total >= 0n)).toBe(true);
  });

  it("returns nothing for no accounts", () => {
    expect(summarizeAccounts([])).toEqual([]);
  });
});
