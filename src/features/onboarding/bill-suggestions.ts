/**
 * The bills the user ticked during statement onboarding (ONB-16), ready
 * for `saveBillAction`. Unticked suggestions are left out (B9).
 */
import type { CategoryKey } from "@/domain/categorization/categories";
import { coverageSpanMonths } from "@/domain/plan-suggestions/coverage";
import {
  suggestBills,
  type BillSuggestion,
} from "@/domain/plan-suggestions/suggest-bills";
import { centsToDollarInput } from "@/lib/money/parse";
import type { BillFormInput } from "@/lib/validation/bill";
import type { BillChoice, ImportSession } from "./import-session";
import { analyzeStatements, classifierAccounts } from "./statement-review";
import type { OnboardingAccount } from "./index";

/** Monthly amounts V2 should use for the essential bills the user approved. */
export function essentialBillCosts(
  suggestions: readonly BillSuggestion[],
  choices: Readonly<Record<string, BillChoice>>,
): { categoryKey: CategoryKey; monthlyCents: bigint }[] {
  const costs: { categoryKey: CategoryKey; monthlyCents: bigint }[] = [];
  for (const suggestion of suggestions) {
    const choice = choices[suggestion.key];
    if (!choice?.approved || !choice.essential || !suggestion.categoryKey) {
      continue;
    }
    costs.push({
      categoryKey: suggestion.categoryKey,
      monthlyCents: suggestion.monthlyCents,
    });
  }
  return costs;
}

export function approvedBillForms(
  suggestions: readonly BillSuggestion[],
  choices: Readonly<Record<string, BillChoice>>,
): BillFormInput[] {
  return suggestions.flatMap((suggestion) => {
    const choice = choices[suggestion.key];
    if (!choice?.approved) return [];
    return [
      {
        id: null,
        name: suggestion.name,
        amountKind: suggestion.amountKind,
        amount: centsToDollarInput(suggestion.amountCents),
        frequency: suggestion.cadence,
        dueDay: choice.dueDay,
        dueMonth: suggestion.dueMonth,
        paymentAccountId: suggestion.accountId,
        isEssential: choice.essential,
        isAutopay: false,
        strategy: "before_due",
        scheduleId: null,
      },
    ];
  });
}

/** Approved bills from the session the wizard still holds, after the plan commits. */
export function billsToSaveFromSession(
  session: ImportSession,
  accounts: readonly OnboardingAccount[],
): BillFormInput[] {
  if (!session.prepared) return [];
  const classifier = classifierAccounts(accounts);
  const analysis = analyzeStatements(
    session.prepared,
    classifier,
    session.choices,
  );
  const suggestions = suggestBills({
    rows: analysis.rows,
    accounts: classifier,
    coverageMonths: coverageSpanMonths(session.prepared.coverage),
  });
  return approvedBillForms(suggestions, session.billChoices);
}
