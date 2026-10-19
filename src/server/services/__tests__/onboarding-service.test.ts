import { describe, expect, it } from "vitest";
import { computeDedupHash } from "@/domain/ingestion/dedup";
import type { ImportBatchInput } from "@/lib/validation/import";
import { setupPlanSchema } from "@/lib/validation/setup-plan";
import type { AccountsRepository } from "@/server/repositories/accounts-repository";
import type { ProfilesRepository } from "@/server/repositories/profiles-repository";
import type {
  OnboardingCommitOutcome,
  OnboardingRepository,
  SetupPlanRows,
} from "@/server/repositories/setup-repository";
import type { Json } from "@/types/database";
import type { FinancialAccountRecord } from "@/types/finance";
import {
  ImportBatchRejectedError,
  OnboardingService,
  bucketIdByCategory,
} from "@/server/services/onboarding-service";
import { buildSetupPlanRows } from "@/server/services/setup-service";

// Synthetic data only.
const USER = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const CHECKING = "11111111-1111-4111-8111-111111111111";
const CLOSED = "44444444-4444-4444-8444-444444444444";

const plan = setupPlanSchema.parse({
  buckets: [
    {
      id: "b-food",
      name: "Food",
      monthlyTarget: 630,
      type: "essential",
      limitMode: "none",
      categoryKeys: ["groceries", "dining_coffee"],
    },
    {
      id: "b-fun",
      name: "Fun",
      monthlyTarget: 100,
      type: "discretionary",
      limitMode: "soft",
    },
  ],
  goals: [],
});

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

class FakeOnboarding implements OnboardingRepository {
  calls: Array<{
    plan: SetupPlanRows;
    batch: Json | null;
    period: { year: number; month: number };
  }> = [];
  async completeStatementOnboarding(
    plan: SetupPlanRows,
    batch: Json | null,
    period: { year: number; month: number },
  ): Promise<OnboardingCommitOutcome> {
    this.calls.push({ plan, batch, period });
    return { status: "saved", inserted: batch ? 1 : 0, skipped: 0 };
  }
}

const profiles: ProfilesRepository = {
  getSettings: async () => ({
    timeZone: "America/New_York",
    onboardedAt: null,
  }),
} as unknown as ProfilesRepository;

const accounts = {
  listAccounts: async () => [
    account(CHECKING, null),
    account(CLOSED, "2026-09-01T00:00:00Z"),
  ],
} as unknown as AccountsRepository;

async function oneRow(accountId: string): Promise<ImportBatchInput> {
  const fields = {
    accountId,
    occurredOn: "2026-09-02",
    amountCents: "4550",
    direction: "outflow" as const,
    rawDescription: "CITY GROCERY",
  };
  return {
    coverage: [{ accountId, start: "2026-07-01", end: "2026-09-30" }],
    transactions: [
      {
        key: "a",
        ...fields,
        transactionType: "purchase",
        movement: "spending",
        pairKey: null,
        categoryKey: "dining_coffee",
        ordinal: 0,
        dedupHash: await computeDedupHash(
          {
            ...fields,
            source: "csv",
            externalId: null,
            amountCents: 4550n,
            pending: false,
          },
          0,
        ),
      },
    ],
    remember: [],
  };
}

describe("OnboardingService.complete", () => {
  // 2026-11-01 03:00 UTC is still October 31 in New York.
  const now = new Date("2026-11-01T03:00:00Z");

  it("maps a merged bucket's categories to its new id and saves both in one call", async () => {
    const repo = new FakeOnboarding();
    const outcome = await new OnboardingService(
      repo,
      profiles,
      accounts,
    ).complete(USER, plan, await oneRow(CHECKING), now);
    expect(outcome).toEqual({ status: "saved", inserted: 1, skipped: 0 });

    const call = repo.calls[0]!;
    expect(call.period).toEqual({ year: 2026, month: 10 });
    const food = call.plan.buckets.find((b) => b.name === "Food")!;
    const batch = call.batch as {
      label: string;
      transactions: Array<{ bucket_id: string }>;
    };
    expect(batch.transactions[0]!.bucket_id).toBe(food.id);
    expect(batch.label).toBe("Statements imported during setup, 2026-10-31");
  });

  it("saves the plan alone for 'use for setup only'", async () => {
    const repo = new FakeOnboarding();
    await new OnboardingService(repo, profiles, accounts).complete(
      USER,
      plan,
      null,
      now,
    );
    expect(repo.calls[0]!.batch).toBeNull();
  });

  it("refuses rows on a closed account and writes nothing", async () => {
    const repo = new FakeOnboarding();
    await expect(
      new OnboardingService(repo, profiles, accounts).complete(
        USER,
        plan,
        await oneRow(CLOSED),
        now,
      ),
    ).rejects.toBeInstanceOf(ImportBatchRejectedError);
    expect(repo.calls).toEqual([]);
  });
});

describe("bucketIdByCategory", () => {
  it("follows the plan's bucket order", () => {
    const rows = buildSetupPlanRows(
      plan,
      (() => {
        let i = 0;
        return () => `id-${(i += 1)}`;
      })(),
    );
    expect([...bucketIdByCategory(plan, rows)]).toEqual([
      ["groceries", "id-1"],
      ["dining_coffee", "id-1"],
    ]);
  });
});

describe("setupPlanSchema categoryKeys", () => {
  it("refuses a category claimed by two buckets", () => {
    const result = setupPlanSchema.safeParse({
      buckets: [
        {
          id: "a",
          name: "A",
          monthlyTarget: 1,
          type: "essential",
          limitMode: "none",
          categoryKeys: ["groceries"],
        },
        {
          id: "b",
          name: "B",
          monthlyTarget: 1,
          type: "essential",
          limitMode: "none",
          categoryKeys: ["groceries"],
        },
      ],
      goals: [],
    });
    expect(result.success).toBe(false);
  });
});
