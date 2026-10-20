import { paydaysBetween, paydaysInMonth } from "@/domain/paychecks/schedule";
import { addDays, formatUtcDate, parseUtcDate } from "@/lib/dates/utc";
import type { ValidatedPaycheckOutcome } from "@/lib/validation/paycheck";
import {
  PayScheduleNotFoundError,
  SupabasePaychecksRepository,
  type PaychecksRepository,
} from "@/server/repositories/paychecks-repository";
import type { AppSupabaseClient } from "@/server/supabase-client";

/** How far back a payday can still be marked. */
export const MARK_BACK_DAYS = 35;
/** Early deposits: a payday this many days ahead can be marked received. */
export const MARK_AHEAD_DAYS = 7;

/** The payday or receipt date can't be recorded. */
export class PaycheckDateError extends Error {
  constructor(
    readonly field: "expectedOn" | "receivedOn",
    message: string,
  ) {
    super(message);
    this.name = "PaycheckDateError";
  }
}

const shift = (date: string, days: number) =>
  formatUtcDate(addDays(parseUtcDate(date), days));

/**
 * Records what happened to a projected payday (criterion 3.3): received, on
 * a date and for an amount, or skipped. Undoing a record makes the payday
 * expected again. Only a payday the schedule actually projects can be
 * recorded, so records always line up with the schedule.
 */
export class PaychecksService {
  constructor(
    private readonly paychecks: Pick<
      PaychecksRepository,
      "listSchedules" | "savePaycheck" | "deletePaycheck"
    >,
  ) {}

  static withSupabaseClient(client: AppSupabaseClient): PaychecksService {
    return new PaychecksService(new SupabasePaychecksRepository(client));
  }

  /** `today` is the user's calendar date. */
  async record(
    userId: string,
    input: ValidatedPaycheckOutcome,
    today: string,
  ): Promise<void> {
    const schedule = (await this.paychecks.listSchedules(userId)).find(
      (s) => s.id === input.scheduleId && s.isActive,
    );
    if (!schedule) throw new PayScheduleNotFoundError();

    const { expectedOn } = input;
    if (
      expectedOn < shift(today, -MARK_BACK_DAYS) ||
      expectedOn > shift(today, MARK_AHEAD_DAYS)
    ) {
      throw new PaycheckDateError(
        "expectedOn",
        "Only paydays from the last five weeks, or the next week, can be marked.",
      );
    }
    if (
      !paydaysBetween(schedule, expectedOn, expectedOn).includes(expectedOn)
    ) {
      throw new PaycheckDateError(
        "expectedOn",
        "That date isn't a payday on this schedule.",
      );
    }

    if (input.outcome === "received") {
      const receivedOn = input.receivedOn!;
      if (receivedOn > today) {
        throw new PaycheckDateError(
          "receivedOn",
          "The day it arrived can't be in the future.",
        );
      }
      if (receivedOn < shift(expectedOn, -MARK_AHEAD_DAYS)) {
        throw new PaycheckDateError(
          "receivedOn",
          "That's more than a week before the payday.",
        );
      }
    }

    const [year, month] = expectedOn.split("-").map(Number) as [number, number];
    const isThirdPaycheck =
      schedule.cadence === "biweekly" &&
      paydaysInMonth(schedule, year, month).indexOf(expectedOn) === 2;

    await this.paychecks.savePaycheck(userId, {
      scheduleId: schedule.id,
      expectedOn,
      expectedAmountCents: schedule.amountCents,
      isThirdPaycheck,
      status: input.outcome,
      receivedOn: input.outcome === "received" ? input.receivedOn : null,
      actualAmountCents:
        input.outcome === "received" ? input.amountCents : null,
    });
  }

  /** Makes a payday expected again. */
  undo(userId: string, scheduleId: string, expectedOn: string) {
    return this.paychecks.deletePaycheck(userId, scheduleId, expectedOn);
  }
}
