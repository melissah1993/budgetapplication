import type {
  ProjectedCadence,
  WeekendRule,
} from "@/domain/paychecks/schedule";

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

export interface UpcomingPaydayView {
  key: string;
  dateLabel: string;
  scheduleName: string;
  amountLabel: string;
}

export interface UpcomingMonthView {
  /** YYYY-MM, a stable key. */
  month: string;
  monthLabel: string;
  paydays: UpcomingPaydayView[];
  /** Expected take-home in this month from today on, labeled as expected. */
  totalLabel: string;
  /** Schedules with three paydays in this month. */
  threePaycheckSchedules: string[];
}

export interface PaychecksViewModel {
  schedules: PayScheduleView[];
  next: { dateLabel: string; amountLabel: string; scheduleName: string } | null;
  months: UpcomingMonthView[];
}
