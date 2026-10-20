import { daysBetweenIsoDates } from "@/lib/dates/utc";
import type { ValidatedPayScheduleForm } from "@/lib/validation/pay-schedule";
import {
  PayScheduleNotFoundError,
  SupabasePaychecksRepository,
  type PayScheduleRecord,
  type PaychecksRepository,
} from "@/server/repositories/paychecks-repository";
import type { AppSupabaseClient } from "@/server/supabase-client";

/** A biweekly payday this far from today is almost certainly a typo. */
export const ANCHOR_WINDOW_DAYS = 366;

/** The payday given for a biweekly schedule is too far from today. */
export class PayScheduleDateError extends Error {
  constructor() {
    super("Enter a payday within a year of today.");
    this.name = "PayScheduleDateError";
  }
}

/**
 * When the user is paid (US-070): reading pay schedules, and creating,
 * editing, pausing, and deleting them. Paydays are projected from these
 * schedules on read; no paycheck rows are stored.
 */
export class PaySchedulesService {
  constructor(
    private readonly paychecks: Pick<
      PaychecksRepository,
      "listSchedules" | "saveSchedule" | "setScheduleActive" | "deleteSchedule"
    >,
  ) {}

  static withSupabaseClient(client: AppSupabaseClient): PaySchedulesService {
    return new PaySchedulesService(new SupabasePaychecksRepository(client));
  }

  list(userId: string): Promise<PayScheduleRecord[]> {
    return this.paychecks.listSchedules(userId);
  }

  /**
   * `today` is the user's calendar date. A biweekly schedule keeps the
   * payday it was given; any other schedule applies from today, or from
   * when it already applied if that was earlier.
   */
  async save(
    userId: string,
    input: ValidatedPayScheduleForm,
    today: string,
  ): Promise<string> {
    let existing: PayScheduleRecord | undefined;
    if (input.id !== null) {
      existing = (await this.paychecks.listSchedules(userId)).find(
        (schedule) => schedule.id === input.id,
      );
      if (!existing) throw new PayScheduleNotFoundError();
    }

    let anchorDate: string;
    if (input.cadence === "biweekly") {
      anchorDate = input.anchorDate!;
      if (
        Math.abs(daysBetweenIsoDates(today, anchorDate)) > ANCHOR_WINDOW_DAYS
      ) {
        throw new PayScheduleDateError();
      }
    } else {
      anchorDate =
        existing &&
        existing.cadence !== "biweekly" &&
        existing.anchorDate < today
          ? existing.anchorDate
          : today;
    }

    return this.paychecks.saveSchedule(userId, {
      id: input.id,
      name: input.name,
      cadence: input.cadence,
      anchorDate,
      payDay: input.payDay,
      secondPayDay: input.secondPayDay,
      weekendRule: input.weekendRule,
      amountCents: input.amount,
    });
  }

  setActive(userId: string, scheduleId: string, active: boolean) {
    return this.paychecks.setScheduleActive(userId, scheduleId, active);
  }

  delete(userId: string, scheduleId: string) {
    return this.paychecks.deleteSchedule(userId, scheduleId);
  }
}
