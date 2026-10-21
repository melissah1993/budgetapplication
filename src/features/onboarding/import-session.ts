/**
 * Everything the import path holds while the user works through it
 * (statement-onboarding.md §5). It lives in React state only — never in
 * sessionStorage, localStorage, or IndexedDB — so statement data is gone
 * when the tab closes ("Leaving and resuming", §8).
 */
import {
  LAST_DAY_OF_MONTH,
  type WeekendRule,
} from "@/domain/paychecks/schedule";
import type {
  IncomeInput,
  PlanOverrides,
} from "@/domain/plan-suggestions/suggest";
import { parseDollarsToCents } from "@/lib/money/parse";
import {
  payScheduleFieldErrors,
  payScheduleFormSchema,
  type PayScheduleFormField,
  type PayScheduleFormInput,
} from "@/lib/validation/pay-schedule";
import type { StatementDraft } from "./statement-draft";
import {
  NO_CHOICES,
  type PreparedStatements,
  type ReviewChoices,
} from "./statement-review";

export const IMPORT_STAGES = [
  "consent",
  "accounts",
  "statements",
  "check",
  "spending",
  "plan",
] as const;

export type ImportStage = (typeof IMPORT_STAGES)[number];

/** The import path's steps as the stepper shows them, then the shared ones. */
export const IMPORT_STEP_LABELS = [
  "What we keep",
  "Accounts",
  "Statements",
  "Check",
  "Spending",
  "Plan",
  "Goals",
  "Review",
] as const;

export type PayCadence = "biweekly" | "semimonthly" | "monthly";

export interface IncomeDraft {
  mode: "stated" | "estimate";
  /** As typed, in dollars. */
  takeHome: string;
  cadence: PayCadence;
  /**
   * D8: save this take-home pay as a pay schedule after the plan commits.
   * Off until the user ticks it. Ignored when income is estimated.
   */
  saveAsSchedule?: boolean;
  /** Employer or other name. Required only when saving. */
  scheduleName?: string;
  /** Biweekly: a payday, YYYY-MM-DD. */
  anchorDate?: string;
  /** Monthly and semimonthly. The panel shows the 15th until one is chosen. */
  payDay?: number | null;
  /** Semimonthly. The panel shows the last day of the month until one is chosen. */
  secondPayDay?: number | null;
  weekendRule?: WeekendRule;
}

/** What the income panel shows for a payday that has not been chosen yet. */
export const INCOME_PAY_DAY_DEFAULT = 15;

export type PayScheduleOptIn =
  | { status: "off" }
  | { status: "ready"; input: PayScheduleFormInput }
  | {
      status: "incomplete";
      errors: Partial<Record<PayScheduleFormField, string>>;
    };

/**
 * The pay schedule the user asked to save (D8), or why it is not ready.
 * Validated with the same schema as the Paychecks form. The plan check
 * uses `incomeInput` either way; this never changes that figure.
 */
export function payScheduleOptIn(draft: IncomeDraft): PayScheduleOptIn {
  if (draft.mode !== "stated" || !draft.saveAsSchedule)
    return { status: "off" };

  const input: PayScheduleFormInput = {
    id: null,
    name: draft.scheduleName ?? "",
    cadence: draft.cadence,
    amount: draft.takeHome,
    anchorDate:
      draft.cadence === "biweekly"
        ? draft.anchorDate?.trim()
          ? draft.anchorDate.trim()
          : null
        : null,
    payDay:
      draft.cadence === "biweekly"
        ? null
        : (draft.payDay ?? INCOME_PAY_DAY_DEFAULT),
    secondPayDay:
      draft.cadence === "semimonthly"
        ? (draft.secondPayDay ?? LAST_DAY_OF_MONTH)
        : null,
    weekendRule: draft.weekendRule ?? "previous_business_day",
  };

  const parsed = payScheduleFormSchema.safeParse(input);
  if (!parsed.success) {
    return {
      status: "incomplete",
      errors: payScheduleFieldErrors(parsed.error),
    };
  }
  return { status: "ready", input };
}

/** A bill the user ticked, or the due day and essential flag they edited. */
export interface BillChoice {
  approved: boolean;
  dueDay: number;
  essential: boolean;
}

export interface ImportSession {
  stage: ImportStage;
  drafts: StatementDraft[];
  /** Null until "Check transactions" has read the statements. */
  prepared: PreparedStatements | null;
  choices: ReviewChoices;
  overrides: PlanOverrides;
  income: IncomeDraft;
  /** The shortfall the user acknowledged (`acknowledgmentKey`), if any. */
  acknowledged: string | null;
  /** Bills the user ticked, by suggestion key. Missing means left off. */
  billChoices: Record<string, BillChoice>;
}

export function newImportSession(): ImportSession {
  return {
    stage: "consent",
    drafts: [],
    prepared: null,
    choices: NO_CHOICES,
    overrides: {},
    // Users are usually paid every two weeks (CLAUDE.md, Product purpose).
    income: {
      mode: "stated",
      takeHome: "",
      cadence: "biweekly",
      saveAsSchedule: false,
      scheduleName: "",
      anchorDate: "",
      payDay: INCOME_PAY_DAY_DEFAULT,
      secondPayDay: LAST_DAY_OF_MONTH,
      weekendRule: "previous_business_day",
    },
    acknowledged: null,
    billChoices: {},
  };
}

/**
 * The income the plan is checked against (D2). Without a usable figure the
 * engine estimates from pay in the statements, and says so.
 */
export function incomeInput(draft: IncomeDraft): IncomeInput {
  if (draft.mode === "stated") {
    const cents = parseDollarsToCents(draft.takeHome);
    if (cents !== null && cents > 0n) {
      return { kind: "stated", takeHomeCents: cents, cadence: draft.cadence };
    }
  }
  return { kind: "estimate_from_statements" };
}

/** True when the take-home field holds something that isn't an amount. */
export function takeHomeInvalid(draft: IncomeDraft): boolean {
  return (
    draft.mode === "stated" &&
    draft.takeHome.trim() !== "" &&
    parseDollarsToCents(draft.takeHome) === null
  );
}
