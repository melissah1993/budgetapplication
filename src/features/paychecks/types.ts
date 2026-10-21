import type {
  ProjectedCadence,
  WeekendRule,
} from "@/domain/paychecks/schedule";
import type { PaycheckStatus } from "@/domain/paychecks/received";

export const feature = "paychecks" as const;

/** What the schedule dialog starts from. */
export interface PayScheduleFormValues {
  /** Null when creating a schedule. */
  id: string | null;
  name: string;
  cadence: ProjectedCadence;
  /** Net pay per paycheck; null until entered. */
  amountCents: bigint | null;
  /** Biweekly: a payday (YYYY-MM-DD). Empty for a new schedule. */
  anchorDate: string;
  payDay: number | null;
  secondPayDay: number | null;
  weekendRule: WeekendRule;
}

export interface PayScheduleView {
  id: string;
  name: string;
  amountLabel: string;
  /** "Every two weeks", "Twice a month · the 1st and 15th", … */
  cadenceLabel: string;
  /** How weekend paydays move; null when they can't fall on one. */
  weekendLabel: string | null;
  /** "Next payday Fri, Oct 23, 2026"; null when paused. */
  nextLabel: string | null;
  /** The next three-paycheck month within a year, for biweekly pay. */
  threePaycheckLabel: string | null;
  isActive: boolean;
  form: PayScheduleFormValues;
}

/** What the "Mark received" dialog starts from. */
export interface PaycheckMarkValues {
  scheduleId: string;
  expectedOn: string;
  dateLabel: string;
  scheduleName: string;
  expectedAmountCents: bigint;
  /** The payday itself, or today if the payday is still ahead. */
  defaultReceivedOn: string;
  /** Today: money can't arrive later than now. */
  latestReceivedOn: string;
}

export interface PaydayView {
  key: string;
  dateLabel: string;
  scheduleName: string;
  /** What arrived once received; otherwise the expected amount. */
  amountLabel: string;
  status: PaycheckStatus;
  /** "Received Fri, Oct 16, 2026", "Skipped", or null while expected. */
  outcomeLabel: string | null;
  /** Null when this payday can't be marked: too far off, or its schedule is paused. */
  mark: PaycheckMarkValues | null;
  /** Set when the payday has a record that can be undone. */
  undo: { scheduleId: string; expectedOn: string } | null;
  /** The bills this paycheck covers (US-072): "Rent, due Sun, Nov 1". */
  covers: { key: string; label: string; amountLabel: string }[];
  /** "$420.00 left after bills", or what the bills exceed it by; null with no bills. */
  leftLabel: string | null;
  /** The bills assigned exceed the paycheck (rules.md Paychecks #6). */
  overAssigned: boolean;
}

export interface UpcomingMonthView {
  /** YYYY-MM, a stable key. */
  month: string;
  monthLabel: string;
  paydays: PaydayView[];
  /** Pay still expected this month from today on, and any already received. */
  totalLabel: string;
  /** Schedules with three paydays in this month. */
  threePaycheckSchedules: string[];
}

export interface PaychecksViewModel {
  schedules: PayScheduleView[];
  next: { dateLabel: string; amountLabel: string; scheduleName: string } | null;
  months: UpcomingMonthView[];
  /** Paydays in the last five weeks, newest first, to mark or review. */
  recent: PaydayView[];
}
