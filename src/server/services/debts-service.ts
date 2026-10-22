import {
  currentAprBasisPoints,
  isLinkableDebtAccount,
  resolvePaidOn,
  type DebtType,
} from "@/domain/debt/record";
import {
  SupabaseAccountsRepository,
  type AccountsRepository,
} from "@/server/repositories/accounts-repository";
import {
  DebtNotFoundError,
  SupabaseDebtsRepository,
  type DebtRecord,
  type DebtsRepository,
} from "@/server/repositories/debts-repository";
import type { AppSupabaseClient } from "@/server/supabase-client";

export class DebtAccountError extends Error {
  constructor() {
    super("Choose one of your credit cards, loans, or mortgages.");
    this.name = "DebtAccountError";
  }
}

export interface DebtSaveInput {
  id: string | null;
  name: string;
  debtType: DebtType;
  balanceCents: bigint;
  minimumPaymentCents: bigint;
  aprBasisPoints: number;
  effectiveOn: string;
  accountId: string | null;
  markPaid: boolean;
}

export class DebtsService {
  constructor(
    private readonly debts: DebtsRepository,
    private readonly accounts: AccountsRepository,
  ) {}

  static withSupabaseClient(client: AppSupabaseClient): DebtsService {
    return new DebtsService(
      new SupabaseDebtsRepository(client),
      new SupabaseAccountsRepository(client),
    );
  }

  async list(userId: string): Promise<DebtRecord[]> {
    return this.debts.listDebts(userId);
  }

  async save(
    userId: string,
    input: DebtSaveInput,
    today: string,
  ): Promise<void> {
    const existing =
      input.id === null
        ? null
        : (await this.debts.listDebts(userId)).find(
            (debt) => debt.id === input.id,
          );
    if (input.id !== null && !existing) throw new DebtNotFoundError();

    if (input.accountId) {
      const account = await this.accounts.getAccount(userId, input.accountId);
      const keeping =
        existing?.accountId === input.accountId && account?.closedAt != null;
      if (
        !account ||
        !isLinkableDebtAccount(account.accountType) ||
        (account.closedAt && !keeping)
      ) {
        throw new DebtAccountError();
      }
    }

    const balanceCents = input.balanceCents;
    const minimumPaymentCents =
      balanceCents === 0n ? 0n : input.minimumPaymentCents;
    const paidOn = resolvePaidOn({
      balanceCents,
      markPaid: input.markPaid,
      existingPaidOn: existing?.paidOn ?? null,
      today,
    });
    const rates = [
      ...(existing?.rates ?? []).filter(
        (rate) => rate.effectiveOn !== input.effectiveOn,
      ),
      {
        effectiveOn: input.effectiveOn,
        aprBasisPoints: input.aprBasisPoints,
      },
    ];

    await this.debts.saveDebt(userId, {
      id: input.id,
      name: input.name,
      debtType: input.debtType,
      balanceCents,
      minimumPaymentCents,
      aprBasisPoints: currentAprBasisPoints(rates, today),
      recordedAprBasisPoints: input.aprBasisPoints,
      effectiveOn: input.effectiveOn,
      accountId: input.accountId,
      paidOn,
    });
  }

  setActive(userId: string, debtId: string, active: boolean): Promise<void> {
    return this.debts.setDebtActive(userId, debtId, active);
  }
}
