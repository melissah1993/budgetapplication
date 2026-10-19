import { describe, expect, it } from "vitest";
import {
  categorizeTransactions,
  rememberCorrection,
  type CategoryAssignment,
} from "@/domain/categorization/categorize";
import { CATEGORIES, CATEGORY_KEYS } from "@/domain/categorization/categories";
import { lookUpDefaultCategory } from "@/domain/categorization/default-dictionary";
import { normalizeMerchant } from "@/domain/categorization/normalize-merchant";
import { applyCategorizationRules } from "@/domain/categorization/apply-rules";
import type { ClassifiedTransaction } from "@/domain/ingestion/classify-movements";
import type { CategorizationRule } from "@/types/finance";

// Synthetic descriptions only.

describe("normalizeMerchant", () => {
  it.each([
    ["SQ *CORNER CAFE #0412 SEATTLE WA", "CORNER CAFE SEATTLE"],
    ["TST* CORNER CAFE 0412", "CORNER CAFE"],
    ["DD *DOORDASH HARBORBISTRO", "DOORDASH HARBORBISTRO"],
    ["PAYPAL *STOREX", "STOREX"],
    ["AMZN Mktp US*2K4AB1C9 Amzn.com/bill WA", "AMZN MKTP US AMZN BILL"],
    ["POS PURCHASE TRADER JOE'S #552", "TRADER JOES"],
    ["DEBIT CARD PURCHASE 1234 GROCERY OUTLET", "GROCERY OUTLET"],
    ["PURCHASE AUTHORIZED ON 09/14 CORNER CAFE", "CORNER CAFE"],
    ["CORNER CAFE XXXX1234", "CORNER CAFE"],
    ["  corner   cafe  ", "CORNER CAFE"],
    ["123456", ""],
  ])("%s → %s", (raw, key) => {
    expect(normalizeMerchant(raw).key).toBe(key);
  });

  it("keeps a state code that is the whole name, and title-cases for display", () => {
    expect(normalizeMerchant("CAFE WA").key).toBe("CAFE WA");
    expect(normalizeMerchant("HARBOR BISTRO").display).toBe("Harbor Bistro");
  });
});

describe("default dictionary", () => {
  it.each([
    ["UBER EATS", "dining_coffee"],
    ["UBER TRIP", "transportation"],
    ["CITY GAS COMPANY", "utilities"],
    ["CORNER GAS STATION", "transportation"],
    ["TRADER JOES", "groceries"],
    ["CORNER CAFE", "dining_coffee"],
    ["NETFLIX", "subscriptions"],
    ["CITY RENT A CAR", "travel"],
    ["MAPLE APARTMENTS RENT", "housing"],
    ["CORNER BOOKSHOP", "shopping"],
  ] as const)("%s → %s", (key, expected) => {
    expect(lookUpDefaultCategory(key)).toBe(expected);
  });

  it("matches whole words only and knows nothing it was not given", () => {
    expect(lookUpDefaultCategory("CAFETERIA SUPPLY")).toBeNull();
    expect(lookUpDefaultCategory("ZQXJ HOLDINGS")).toBeNull();
    expect(lookUpDefaultCategory("")).toBeNull();
  });

  it("covers every category with a label and bucket type", () => {
    for (const key of CATEGORY_KEYS) {
      expect(CATEGORIES[key].label.length).toBeGreaterThan(0);
    }
    expect(CATEGORIES.groceries.bucketType).toBe("essential");
    expect(CATEGORIES.dining_coffee.bucketType).toBe("discretionary");
    expect(CATEGORIES.debt_payments.bucketType).toBe("debt");
  });
});

let counter = 0;
function row(
  rawDescription: string,
  fields: Partial<ClassifiedTransaction> = {},
): ClassifiedTransaction {
  counter += 1;
  return {
    key: `c${counter}`,
    accountId: "acct-checking",
    source: "csv",
    externalId: null,
    occurredOn: "2026-10-01",
    amountCents: 1000n,
    direction: "outflow",
    rawDescription,
    pending: false,
    transactionType: "purchase",
    movement: "spending",
    pairKey: null,
    transferPurpose: null,
    obligationKind: null,
    reasons: ["purchase"],
    ...fields,
  };
}

const rule = (fields: Partial<CategorizationRule>): CategorizationRule => ({
  id: "rule-1",
  matchType: "contains",
  matchPattern: "CORNER CAFE",
  priority: 1,
  transactionType: null,
  bucketId: "bucket-coffee",
  merchantId: null,
  isActive: true,
  ...fields,
});

describe("categorizeTransactions precedence", () => {
  const coffee = row("SQ *CORNER CAFE #0412");

  it("uses the dictionary when nothing else applies", () => {
    const [result] = categorizeTransactions({ transactions: [coffee] });
    expect(result).toMatchObject({
      assignment: { kind: "category", categoryKey: "dining_coffee" },
      categorySource: "dictionary",
      merchant: { key: "CORNER CAFE", display: "Corner Cafe" },
    });
  });

  it("a saved rule beats the dictionary, matching the raw description or the merchant key", () => {
    const [byRaw] = categorizeTransactions({
      transactions: [coffee],
      rules: [rule({})],
    });
    expect(byRaw).toMatchObject({
      assignment: { kind: "bucket", bucketId: "bucket-coffee" },
      categorySource: "user_rule",
      matchedRuleId: "rule-1",
    });
    const [byKey] = categorizeTransactions({
      transactions: [row("POS PURCHASE TRADER JOE'S #552")],
      rules: [rule({ matchPattern: "TRADER JOES", bucketId: "bucket-food" })],
    });
    expect(byKey?.assignment).toEqual({
      kind: "bucket",
      bucketId: "bucket-food",
    });
  });

  it("the user's edit in this session beats everything", () => {
    const edit: CategoryAssignment = {
      kind: "category",
      categoryKey: "family_gifts",
    };
    const [result] = categorizeTransactions({
      transactions: [coffee],
      rules: [rule({})],
      sessionEdits: new Map([[coffee.key, edit]]),
    });
    expect(result).toMatchObject({
      assignment: edit,
      categorySource: "session_edit",
    });
  });

  it("movements imply their category: mortgage → Housing, loan → Debt Payments, interest → Interest & fees", () => {
    const results = categorizeTransactions({
      transactions: [
        row("MORTGAGE PMT", {
          movement: "obligation",
          transactionType: "debt_payment",
          obligationKind: "housing",
        }),
        row("AUTO LOAN PMT", {
          movement: "obligation",
          transactionType: "debt_payment",
          obligationKind: "debt_payments",
        }),
        row("INTEREST CHARGE", { transactionType: "interest" }),
        row("ATM WITHDRAWAL", { transactionType: "cash_withdrawal" }),
      ],
    });
    expect(results.map((r) => r.assignment)).toEqual([
      { kind: "category", categoryKey: "housing" },
      { kind: "category", categoryKey: "debt_payments" },
      { kind: "category", categoryKey: "interest_fees" },
      { kind: "category", categoryKey: "cash_spending" },
    ]);
  });

  it("transfers, card payments, income, and review items get no category", () => {
    const results = categorizeTransactions({
      transactions: [
        row("TRANSFER TO 5678", { movement: "transfer" }),
        row("AMEX EPAYMENT", { movement: "card_payment" }),
        row("SYNTHETIC PAYROLL CAFE", {
          movement: "income",
          direction: "inflow",
        }),
        row("ZELLE FROM J", { movement: "needs_review", direction: "inflow" }),
        row("ATM WITHDRAWAL", {
          movement: "needs_review",
          transactionType: "cash_withdrawal",
        }),
      ],
      rules: [rule({ matchPattern: "CAFE" })],
    });
    expect(results.map((r) => r.assignment)).toEqual([
      null,
      null,
      null,
      null,
      null,
    ]);
  });

  it("a refund takes its purchase's category (T10), wherever that came from", () => {
    const purchase = row("SQ *STORE X BOOKSHOP");
    const refund = row("STORE X BOOKSHOP", {
      direction: "inflow",
      movement: "refund",
      transactionType: "refund",
      pairKey: purchase.key,
    });
    const results = categorizeTransactions({
      transactions: [purchase, refund],
      sessionEdits: new Map([
        [
          purchase.key,
          { kind: "category", categoryKey: "family_gifts" } as const,
        ],
      ]),
    });
    expect(results[1]).toMatchObject({
      assignment: { kind: "category", categoryKey: "family_gifts" },
      categorySource: "refund_of_purchase",
    });
  });

  it("leaves a purchase it cannot place uncategorized rather than guessing", () => {
    const [result] = categorizeTransactions({
      transactions: [row("ZQXJ HOLDINGS 4417")],
    });
    expect(result).toMatchObject({ assignment: null, categorySource: null });
  });
});

describe("remembered corrections", () => {
  it("remembers the merchant key, which matches the next import's rows", () => {
    const draft = rememberCorrection(
      { rawDescription: "SQ *CORNER CAFE #0412" },
      { kind: "category", categoryKey: "family_gifts" },
    );
    expect(draft).toEqual({
      matchType: "contains",
      matchPattern: "CORNER CAFE",
      assignment: { kind: "category", categoryKey: "family_gifts" },
    });
    // Saved later with a bucket id, it categorizes a differently-written row.
    const [next] = categorizeTransactions({
      transactions: [row("TST* CORNER CAFE 0999")],
      rules: [
        rule({ matchPattern: draft!.matchPattern, bucketId: "bucket-gifts" }),
      ],
    });
    expect(next?.assignment).toEqual({
      kind: "bucket",
      bucketId: "bucket-gifts",
    });
  });

  it("refuses to remember when no merchant is left", () => {
    expect(
      rememberCorrection(
        { rawDescription: "123 456" },
        { kind: "category", categoryKey: "shopping" },
      ),
    ).toBeNull();
  });
});

describe("regex rule guard", () => {
  it("skips a regex pattern longer than 200 characters", () => {
    const long = `(a+)+${"b".repeat(200)}`;
    expect(
      applyCategorizationRules("aaaa", [
        rule({ matchType: "regex", matchPattern: long }),
      ]).matchedRuleId,
    ).toBeUndefined();
  });
});
