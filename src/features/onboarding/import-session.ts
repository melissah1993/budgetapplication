/**
 * Everything the import path holds while the user works through it
 * (statement-onboarding.md §5). It lives in React state only — never in
 * sessionStorage, localStorage, or IndexedDB — so statement data is gone
 * when the tab closes ("Leaving and resuming", §8).
 */
import type {
  IncomeInput,
  PlanOverrides,
} from "@/domain/plan-suggestions/suggest";
import { parseDollarsToCents } from "@/lib/money/parse";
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
}

export function newImportSession(): ImportSession {
  return {
    stage: "consent",
    drafts: [],
    prepared: null,
    choices: NO_CHOICES,
    overrides: {},
    // Users are usually paid every two weeks (CLAUDE.md, Product purpose).
    income: { mode: "stated", takeHome: "", cadence: "biweekly" },
    acknowledged: null,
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
