import { describe, expect, it } from "vitest";
import { SafeToSpendService } from "@/server/services/safe-to-spend-service";
import type { AccountsRepository } from "@/server/repositories/accounts-repository";
import type { AccountBalance } from "@/types/finance";

class FakeAccountsRepository implements AccountsRepository {
  constructor(private readonly balances: AccountBalance[]) {}

  async listSpendableBalances(): Promise<AccountBalance[]> {
    return this.balances;
  }
}

describe("SafeToSpendService", () => {
  it("composes repository account balances with the safe-to-spend domain calculation", async () => {
    const service = new SafeToSpendService(
      new FakeAccountsRepository([
        {
          accountId: "11111111-1111-1111-1111-111111111111",
          balanceCents: 150_000n,
          isEmergencySavings: false,
          accountType: "checking",
        },
        {
          accountId: "22222222-2222-2222-2222-222222222222",
          balanceCents: 500_000n,
          isEmergencySavings: true,
          accountType: "savings",
        },
      ]),
    );

    const result = await service.calculate("user-1", {
      horizonStart: "2026-08-02T00:00:00.000Z",
      horizonEnd: "2026-08-15T00:00:00.000Z",
    });

    expect(result.spendableCashCents).toBe(150_000n);
    expect(result.amountCents).toBe(150_000n);
    expect(result.horizonEnd).toBe("2026-08-15T00:00:00.000Z");
  });
});
