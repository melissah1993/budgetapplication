import type { ValidatedBillForm } from "@/lib/validation/bill";
import type { FinancialAccountRecord } from "@/types/finance";
import {
  SupabaseAccountsRepository,
  type AccountsRepository,
} from "@/server/repositories/accounts-repository";
import {
  BillNotFoundError,
  SupabaseBillsRepository,
  type BillsRepository,
  type FundedBill,
} from "@/server/repositories/bills-repository";
import { SupabasePaychecksRepository } from "@/server/repositories/paychecks-repository";
import type { PayScheduleRecord } from "@/domain/paychecks/schedule";
import type { AppSupabaseClient } from "@/server/supabase-client";

/** The account chosen to pay a bill is not one of the user's open accounts. */
export class BillAccountError extends Error {
  constructor() {
    super("Choose one of your open accounts.");
    this.name = "BillAccountError";
  }
}

/** The pay schedule chosen to fund a bill is not one of the user's. */
export class BillScheduleError extends Error {
  constructor() {
    super("Choose one of your pay schedules.");
    this.name = "BillScheduleError";
  }
}

export interface BillsOverview {
  bills: FundedBill[];
  /** Every account, so a bill paid from a closed one still names it. */
  accounts: FinancialAccountRecord[];
  /** Active schedules end the "due before your next payday" window. */
  schedules: PayScheduleRecord[];
}

/**
 * Recurring bills (rules.md Bills; criteria 3.4–3.8): reading them, and
 * creating, editing, pausing, and deleting them. Due dates are projected on
 * read; nothing about an individual due date is stored yet.
 */
export class BillsService {
  constructor(
    private readonly bills: BillsRepository,
    private readonly accounts: Pick<AccountsRepository, "listAccounts">,
    private readonly schedules: {
      listSchedules(userId: string): Promise<PayScheduleRecord[]>;
    },
  ) {}

  static withSupabaseClient(client: AppSupabaseClient): BillsService {
    return new BillsService(
      new SupabaseBillsRepository(client),
      new SupabaseAccountsRepository(client),
      new SupabasePaychecksRepository(client),
    );
  }

  async overview(userId: string): Promise<BillsOverview> {
    const [bills, accounts, schedules] = await Promise.all([
      this.bills.listBills(userId),
      this.accounts.listAccounts(userId),
      this.schedules.listSchedules(userId),
    ]);
    return { bills, accounts, schedules };
  }

  /** The payment account must be the user's and open. */
  async save(userId: string, input: ValidatedBillForm): Promise<string> {
    const [accounts, bills, schedules] = await Promise.all([
      this.accounts.listAccounts(userId),
      input.id === null ? Promise.resolve([]) : this.bills.listBills(userId),
      input.scheduleId === null
        ? Promise.resolve([])
        : this.schedules.listSchedules(userId),
    ]);
    if (input.id !== null && !bills.some((bill) => bill.id === input.id)) {
      throw new BillNotFoundError();
    }
    const account = accounts.find((a) => a.id === input.paymentAccountId);
    if (!account || account.closedAt !== null) {
      throw new BillAccountError();
    }
    if (
      input.scheduleId !== null &&
      !schedules.some((schedule) => schedule.id === input.scheduleId)
    ) {
      throw new BillScheduleError();
    }

    return this.bills.saveBill(userId, {
      id: input.id,
      name: input.name,
      amountCents: input.amount,
      amountKind: input.amountKind,
      frequency: input.frequency,
      dueDay: input.dueDay,
      dueMonth: input.dueMonth,
      paymentAccountId: input.paymentAccountId,
      isEssential: input.isEssential,
      isAutopay: input.isAutopay,
      strategy: input.strategy,
      scheduleId: input.scheduleId,
    });
  }

  setActive(userId: string, billId: string, active: boolean) {
    return this.bills.setBillActive(userId, billId, active);
  }

  delete(userId: string, billId: string) {
    return this.bills.deleteBill(userId, billId);
  }
}
