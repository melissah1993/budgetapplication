import type { BillAmountKind, BillFrequency } from "@/domain/cash-flow/bills";
import type {
  FundingStatus,
  FundingStrategy,
} from "@/domain/cash-flow/bill-funding";

export const feature = "bills" as const;

/** What the bill dialog starts from. */
export interface BillFormValues {
  /** Null when creating a bill. */
  id: string | null;
  name: string;
  amountKind: BillAmountKind;
  /** Null until entered. */
  amountCents: bigint | null;
  frequency: BillFrequency;
  dueDay: number;
  dueMonth: number | null;
  paymentAccountId: string | null;
  isEssential: boolean;
  isAutopay: boolean;
  strategy: FundingStrategy;
  /** The pay schedule it's paid from; null means any. */
  scheduleId: string | null;
}

export interface BillView {
  id: string;
  name: string;
  /** "$1,500.00", or "$120.00" for an estimate, with `isEstimate` set. */
  amountLabel: string;
  /** "/ month", "/ quarter", or "/ year". */
  periodLabel: string;
  isEstimate: boolean;
  /** "Monthly · due the 1st", "Yearly · due Mar 15", … */
  cadenceLabel: string;
  /** "Next due Sun, Nov 1, 2026"; null when paused. */
  nextDueLabel: string | null;
  /** "Paid from Everyday checking •••• 1234". */
  accountLabel: string;
  essentialLabel: "Essential" | "Optional";
  /** Autopay and funding are separate facts (rules.md Bills #6). */
  autopayLabel: "Autopay on" | "Autopay off";
  /** "From the last payday before it's due · Main job". */
  fundingRuleLabel: string;
  /**
   * Which paycheck covers the next due date: "Planned from the Oct 30
   * paycheck", "Funded by …", "No payday in the five weeks before it's due".
   * Null when paused.
   */
  fundingLabel: string | null;
  /** Null when paused or when there's no pay schedule. */
  fundingStatus: FundingStatus | null;
  isActive: boolean;
  form: BillFormValues;
}

export interface DueBillView {
  key: string;
  dateLabel: string;
  name: string;
  amountLabel: string;
  isEstimate: boolean;
  /** Which paycheck covers it, as on the bill. */
  fundingLabel: string;
}

export type DueSoonView =
  | { status: "no_payday" }
  | {
      status: "ready";
      paydayLabel: string;
      items: DueBillView[];
      totalLabel: string;
    };

export interface BillsViewModel {
  bills: BillView[];
  dueSoon: DueSoonView;
  /** Open accounts a bill can be paid from. */
  accountOptions: { value: string; label: string }[];
  /** Active pay schedules a bill can be paid from. */
  scheduleOptions: { value: string; label: string }[];
}
