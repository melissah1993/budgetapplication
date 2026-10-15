import { describe, expect, it } from "vitest";
import { accountFormSchema } from "@/lib/validation/account";
import {
  AccountNotFoundError,
  type AccountSave,
  type AccountsRepository,
} from "@/server/repositories/accounts-repository";
import { AccountsService } from "@/server/services/accounts-service";
import type { AccountBalance, FinancialAccountRecord } from "@/types/finance";

const USER = "11111111-1111-4111-8111-111111111111";
const ACCOUNT_ID = "22222222-2222-4222-8222-222222222222";
const NEW_ID = "33333333-3333-4333-8333-333333333333";

function record(
  overrides: Partial<FinancialAccountRecord> = {},
): FinancialAccountRecord {
  return {
    id: ACCOUNT_ID,
    name: "Everyday checking",
    accountType: "checking",
    role: "spending",
    institutionName: null,
    maskedIdentifier: "1234",
    balanceCents: 150_000n,
    balanceAsOf: "2026-10-01T12:00:00.000Z",
    closedAt: null,
    source: "manual",
    ...overrides,
  };
}

class FakeAccountsRepository implements AccountsRepository {
  saves: AccountSave[] = [];
  closures: Array<{ accountId: string; closed: boolean }> = [];

  constructor(public accounts: FinancialAccountRecord[] = []) {}

  async listSpendableBalances(): Promise<AccountBalance[]> {
    return [];
  }
  async listAccounts(): Promise<FinancialAccountRecord[]> {
    return this.accounts;
  }
  async getAccount(
    _userId: string,
    accountId: string,
  ): Promise<FinancialAccountRecord | null> {
    return this.accounts.find((account) => account.id === accountId) ?? null;
  }
  async saveAccount(input: AccountSave): Promise<string> {
    this.saves.push(input);
    return input.id ?? NEW_ID;
  }
  async setAccountClosed(accountId: string, closed: boolean): Promise<void> {
    this.closures.push({ accountId, closed });
  }
}

function form(overrides: Record<string, unknown> = {}) {
  return accountFormSchema.parse({
    id: null,
    name: "Everyday checking",
    accountType: "checking",
    role: "spending",
    institutionName: "Example Bank",
    lastFour: "1234",
    balance: "1500",
    ...overrides,
  });
}

describe("AccountsService.overview", () => {
  it("groups open accounts and keeps closed ones apart", async () => {
    const service = new AccountsService(
      new FakeAccountsRepository([
        record(),
        record({ id: "e", role: "emergency", balanceCents: 900_000n }),
        record({ id: "x", closedAt: "2026-09-01T00:00:00.000Z" }),
      ]),
    );

    const overview = await service.overview(USER);

    expect(overview.groups.map((group) => group.group)).toEqual([
      "spendable",
      "protected",
    ]);
    expect(overview.closed.map((account) => account.id)).toEqual(["x"]);
  });
});

describe("AccountsService.saveAccount", () => {
  it("creates an account with its opening balance", async () => {
    const repo = new FakeAccountsRepository();

    await expect(
      new AccountsService(repo).saveAccount(USER, form()),
    ).resolves.toBe(NEW_ID);
    expect(repo.saves).toEqual([
      {
        id: null,
        name: "Everyday checking",
        accountType: "checking",
        role: "spending",
        institutionName: "Example Bank",
        maskedIdentifier: "1234",
        balanceCents: 150_000n,
      },
    ]);
  });

  it("edits without touching the balance when none is given", async () => {
    const repo = new FakeAccountsRepository([record()]);

    await new AccountsService(repo).saveAccount(
      USER,
      form({ id: ACCOUNT_ID, name: "Main checking", balance: "" }),
    );

    expect(repo.saves[0]).toMatchObject({
      id: ACCOUNT_ID,
      name: "Main checking",
      balanceCents: null,
    });
  });

  it("refuses to edit a closed or missing account", async () => {
    const repo = new FakeAccountsRepository([
      record({ closedAt: "2026-09-01T00:00:00.000Z" }),
    ]);
    const service = new AccountsService(repo);

    await expect(
      service.saveAccount(USER, form({ id: ACCOUNT_ID })),
    ).rejects.toBeInstanceOf(AccountNotFoundError);
    await expect(
      service.saveAccount(USER, form({ id: NEW_ID })),
    ).rejects.toBeInstanceOf(AccountNotFoundError);
    expect(repo.saves).toHaveLength(0);
  });
});

describe("AccountsService.setClosed", () => {
  it("closes an open account and reopens a closed one", async () => {
    const repo = new FakeAccountsRepository([
      record(),
      record({ id: "x", closedAt: "2026-09-01T00:00:00.000Z" }),
    ]);
    const service = new AccountsService(repo);

    await service.setClosed(USER, ACCOUNT_ID, true);
    await service.setClosed(USER, "x", false);

    expect(repo.closures).toEqual([
      { accountId: ACCOUNT_ID, closed: true },
      { accountId: "x", closed: false },
    ]);
  });

  it("refuses to close an account twice or reopen an open one", async () => {
    const repo = new FakeAccountsRepository([record()]);
    const service = new AccountsService(repo);

    await expect(
      service.setClosed(USER, ACCOUNT_ID, false),
    ).rejects.toBeInstanceOf(AccountNotFoundError);
    await expect(service.setClosed(USER, NEW_ID, true)).rejects.toBeInstanceOf(
      AccountNotFoundError,
    );
    expect(repo.closures).toHaveLength(0);
  });
});
