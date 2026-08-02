import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import type { SafeToSpendResult } from "@/types/finance";
import { calculateSafeToSpend } from "@/domain/cash-flow/safe-to-spend";
import {
  SupabaseAccountsRepository,
  type AccountsRepository,
} from "@/server/repositories/accounts-repository";

export interface SafeToSpendHorizon {
  horizonStart: string;
  horizonEnd: string;
}

/**
 * Composes repository reads with the pure safe-to-spend domain calculation.
 * Only account balances are wired to real data so far — committed bills,
 * debt payments, savings, goal contributions, buffer, and pending
 * authorizations still need their own repositories and are passed as
 * zero/empty until then, so this service is honest about what it actually
 * knows rather than fabricating obligations it can't yet read.
 */
export class SafeToSpendService {
  constructor(private readonly accounts: AccountsRepository) {}

  static withSupabaseClient(
    client: SupabaseClient<Database>,
  ): SafeToSpendService {
    return new SafeToSpendService(new SupabaseAccountsRepository(client));
  }

  async calculate(
    userId: string,
    horizon: SafeToSpendHorizon,
  ): Promise<SafeToSpendResult> {
    const accounts = await this.accounts.listSpendableBalances(userId);

    return calculateSafeToSpend({
      horizonStart: horizon.horizonStart,
      horizonEnd: horizon.horizonEnd,
      accounts,
      confirmedIncomeCents: 0n,
      committedBills: [],
      committedMinimumDebtPayments: [],
      committedExtraDebtPayments: [],
      committedSavings: [],
      committedGoalContributions: [],
      requiredCashBufferCents: 0n,
      pendingAuthorizationsCents: 0n,
    });
  }
}
