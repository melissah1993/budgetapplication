import type { SafeToSpendResult } from "@/types/finance";
import { billsDueBetween } from "@/domain/cash-flow/bills";
import {
  billsReservedFromCash,
  calculateSafeToSpend,
  isSpendableAccount,
  pendingAuthorizationCents,
  reserveLargerCardObligation,
  type BillDueFromAccount,
  staleBalanceWarning,
  staleSpendableBalances,
} from "@/domain/cash-flow/safe-to-spend";
import { addDays, formatUtcDate, parseUtcDate } from "@/lib/dates/utc";
import {
  assessSafeToSpendReadiness,
  type SafeToSpendAssessment,
} from "@/domain/cash-flow/safe-to-spend-readiness";
import { resolveCommittedGoalContributions } from "@/domain/goals/resolve-goal-commitments";
import {
  confirmedIncomeCents,
  nextOpenPaycheck,
} from "@/domain/paychecks/received";
import {
  upcomingPaychecks,
  type ScheduledPaycheck,
} from "@/domain/paychecks/schedule";
import {
  SupabaseAccountsRepository,
  type AccountsRepository,
} from "@/server/repositories/accounts-repository";
import {
  SupabaseBillsRepository,
  type BillsRepository,
} from "@/server/repositories/bills-repository";
import {
  SupabaseDebtsRepository,
  type DebtsRepository,
} from "@/server/repositories/debts-repository";
import {
  SupabasePaychecksRepository,
  type PaychecksRepository,
} from "@/server/repositories/paychecks-repository";
import {
  SupabaseProfilesRepository,
  type ProfilesRepository,
} from "@/server/repositories/profiles-repository";
import {
  SupabaseGoalsRepository,
  type GoalsRepository,
} from "@/server/repositories/goals-repository";
import {
  SupabaseTransactionsRepository,
  type TransactionsRepository,
} from "@/server/repositories/transactions-repository";
import type { AppSupabaseClient } from "@/server/supabase-client";

export interface SafeToSpendHorizon {
  horizonStart: string;
  /** ISO date YYYY-MM-DD for next paycheck / horizon end date portion */
  horizonEnd: string;
}

/**
 * The dashboard shows a Safe to Spend amount once every input exists.
 * Released 2026-10-23 after the Phase 6 review: the service builds the
 * baseline formula in rules.md, line items name every term, a negative
 * result names the obligation that crosses zero, stale balances are used
 * and labeled, and pending authorizations are unsettled cash leaving a
 * spendable account. The horizon is the next open paycheck. A second
 * horizon through month end is not calculated.
 */
export const SAFE_TO_SPEND_AMOUNT_RELEASED = true;

/**
 * Composes repository reads with the pure safe-to-spend domain calculation.
 */
export class SafeToSpendService {
  private readonly releaseAmount: boolean;
  private readonly pending: Pick<TransactionsRepository, "listPending"> | null;

  constructor(
    private readonly accounts: AccountsRepository,
    private readonly profiles: ProfilesRepository,
    private readonly bills: BillsRepository,
    private readonly debts: DebtsRepository,
    private readonly paychecks: PaychecksRepository,
    private readonly goals: GoalsRepository,
    options: {
      releaseAmount?: boolean;
      pending?: Pick<TransactionsRepository, "listPending">;
    } = {},
  ) {
    this.releaseAmount = options.releaseAmount ?? SAFE_TO_SPEND_AMOUNT_RELEASED;
    this.pending = options.pending ?? null;
  }

  /**
   * `goals` may be passed in so a caller rendering both this and GoalsService
   * shares one repository, letting it collapse their overlapping reads.
   */
  static withSupabaseClient(
    client: AppSupabaseClient,
    goals?: GoalsRepository,
  ): SafeToSpendService {
    return new SafeToSpendService(
      new SupabaseAccountsRepository(client),
      new SupabaseProfilesRepository(client),
      new SupabaseBillsRepository(client),
      new SupabaseDebtsRepository(client),
      new SupabasePaychecksRepository(client),
      goals ?? new SupabaseGoalsRepository(client),
      { pending: new SupabaseTransactionsRepository(client) },
    );
  }

  /**
   * The next payday across active pay schedules that hasn't been marked
   * received or skipped; it ends the horizon. Expected only: its amount is
   * never counted as cash here (criterion 3.3).
   */
  private async nextPaycheck(
    userId: string,
    asOfDate: string,
  ): Promise<ScheduledPaycheck | null> {
    // Every cadence pays at least twice in any 70 days.
    const through = formatUtcDate(addDays(parseUtcDate(asOfDate), 70));
    const [schedules, records] = await Promise.all([
      this.paychecks.listSchedules(userId),
      this.paychecks.listPaychecks(userId, asOfDate, through),
    ]);
    const active = schedules.filter((schedule) => schedule.isActive);
    const farthest = active.reduce(
      (latest, schedule) =>
        schedule.anchorDate > latest ? schedule.anchorDate : latest,
      through,
    );
    // A schedule that starts later still has a next payday.
    const window =
      farthest > through
        ? formatUtcDate(addDays(parseUtcDate(farthest), 70))
        : through;
    return nextOpenPaycheck(
      upcomingPaychecks(active, asOfDate, window),
      records,
      asOfDate,
    );
  }

  /**
   * Pay marked received after the spendable balances were last confirmed,
   * at the amount that arrived (rules.md Safe to spend #9). The balances'
   * latest confirmation is the cut-off: pay received on or before it may
   * already be in them. Which account a paycheck lands in isn't known, so
   * the latest confirmation of any spendable account is used, which counts
   * less, never more.
   */
  private async confirmedIncome(
    userId: string,
    asOfDate: string,
  ): Promise<bigint> {
    const accounts = await this.accounts.listAccounts(userId);
    const confirmations = accounts
      .filter(
        (account) =>
          account.closedAt === null &&
          account.balanceAsOf !== null &&
          isSpendableAccount({
            accountId: account.id,
            balanceCents: account.balanceCents,
            isEmergencySavings: account.role === "emergency",
            accountType: account.accountType,
          }),
      )
      .map((account) => account.balanceAsOf!.slice(0, 10));
    if (confirmations.length === 0) return 0n;
    const balancesConfirmedOn = confirmations.reduce((latest, date) =>
      date > latest ? date : latest,
    );
    const received = await this.paychecks.listReceivedAfter(
      userId,
      balancesConfirmedOn,
    );
    return confirmedIncomeCents(received, {
      balancesConfirmedOn,
      today: asOfDate,
    });
  }

  /**
   * The entry point for anything shown to a user: calculates only when the
   * inputs exist, and otherwise reports what is missing. `calculate` on its
   * own returns a plausible-looking amount from an empty ledger.
   */
  async assess(
    userId: string,
    horizon: SafeToSpendHorizon,
  ): Promise<SafeToSpendAssessment> {
    const asOfDate = horizon.horizonStart.slice(0, 10);
    const [accounts, nextPaycheck, activeRecurringBillCount] =
      await Promise.all([
        this.accounts.listSpendableBalances(userId),
        this.nextPaycheck(userId, asOfDate),
        this.bills.countActiveBills(userId),
      ]);

    const readiness = assessSafeToSpendReadiness({
      accounts,
      hasUpcomingPaycheck: nextPaycheck !== null,
      activeRecurringBillCount,
    });
    if (!readiness.ready) {
      return { status: "unavailable", missing: readiness.missing };
    }
    if (!this.releaseAmount) {
      return { status: "withheld" };
    }

    return {
      status: "available",
      result: await this.calculate(userId, horizon),
    };
  }

  /**
   * Committed, active bills due from today through the end of the horizon,
   * both inclusive, once per due date, when they are paid from checking,
   * cash, or a card or other debt (rules.md Bills #3). A card's bills are
   * weighed against its debt's minimum in `calculate`. A bill whose date has
   * already passed this month is not counted: paying it is not tracked yet,
   * so an overdue bill is not reserved either.
   */
  private async committedBillsDue(
    userId: string,
    asOfDate: string,
    horizonEndDate: string,
  ): Promise<BillDueFromAccount[]> {
    const [bills, accounts] = await Promise.all([
      this.bills.listBills(userId),
      this.accounts.listAccounts(userId),
    ]);
    const accountTypeById = new Map(
      accounts.map((account) => [account.id, account.accountType]),
    );
    const reserved = billsReservedFromCash(
      bills.filter((bill) => bill.isActive && bill.isCommitted),
      accountTypeById,
    );
    const paymentAccountByBill = new Map(
      reserved.map((bill) => [bill.id, bill.paymentAccountId]),
    );
    return billsDueBetween(reserved, asOfDate, horizonEndDate).map((due) => ({
      id: due.billId,
      label: due.name,
      amountCents: due.amountCents,
      dueDate: due.dueOn,
      paymentAccountId: paymentAccountByBill.get(due.billId) ?? null,
    }));
  }

  async calculate(
    userId: string,
    horizon: SafeToSpendHorizon,
  ): Promise<SafeToSpendResult> {
    const asOfDate = horizon.horizonStart.slice(0, 10);
    const horizonEndDate = horizon.horizonEnd.slice(0, 10);

    const next = await this.nextPaycheck(userId, asOfDate);
    const effectiveHorizonEnd = next?.expectedOn ?? horizonEndDate;

    const [
      accounts,
      requiredCashBufferCents,
      billsDue,
      minimumsDue,
      allocationBundle,
      recurringFundingTargets,
      confirmedIncome,
      pendingRows,
    ] = await Promise.all([
      this.accounts.listSpendableBalances(userId),
      this.profiles.getRequiredCashBufferCents(userId),
      this.committedBillsDue(userId, asOfDate, effectiveHorizonEnd),
      this.debts.listMinimumPaymentsDue(userId),
      this.paychecks.listCommittedAllocationsInHorizon(
        userId,
        effectiveHorizonEnd,
      ),
      this.goals.listRecurringFundingCommitments(userId, asOfDate),
      this.confirmedIncome(userId, asOfDate),
      this.pending ? this.pending.listPending(userId) : Promise.resolve([]),
    ]);

    // A card with a debt reserves its minimum or its bills, whichever is
    // larger, never both (rules.md Bills #3).
    const { bills: committedBills, minimums: committedMinimumDebtPayments } =
      reserveLargerCardObligation(billsDue, minimumsDue);

    // Dated bucket allocations inside the horizon are the precise commitment;
    // a funding bucket's whole-period target only stands in when nothing is
    // scheduled for it. Each row is therefore reserved exactly once.
    const committedGoalContributions = resolveCommittedGoalContributions({
      recurringFundingTargets,
      scheduledBucketAllocations: [
        ...allocationBundle.savings,
        ...allocationBundle.extraDebt,
      ],
      oneOffGoalAllocations: allocationBundle.goals,
    });

    const result = calculateSafeToSpend({
      horizonStart: horizon.horizonStart,
      horizonEnd: `${effectiveHorizonEnd}T23:59:59.000Z`,
      accounts,
      confirmedIncomeCents: confirmedIncome,
      committedBills,
      committedMinimumDebtPayments,
      committedExtraDebtPayments: allocationBundle.extraDebt,
      committedSavings: allocationBundle.savings,
      committedGoalContributions,
      requiredCashBufferCents,
      pendingAuthorizationsCents: pendingAuthorizationCents(
        pendingRows,
        accounts,
      ),
    });

    const stale = staleSpendableBalances(accounts, asOfDate);
    if (stale.length === 0) return result;
    return {
      ...result,
      warnings: [...result.warnings, staleBalanceWarning(stale)],
    };
  }
}
