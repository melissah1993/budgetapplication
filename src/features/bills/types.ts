import type { BillAmountKind, BillFrequency } from "@/domain/cash-flow/bills";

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
  fundingLabel: string;
  isActive: boolean;
  form: BillFormValues;
}

export interface DueBillView {
  key: string;
  dateLabel: string;
  name: string;
  amountLabel: string;
  isEstimate: boolean;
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
}
