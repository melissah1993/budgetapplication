import { accountTypeOptions } from "@/features/accounts";
import type { FinancialAccountRecord } from "@/types/finance";
import type { OnboardingAccount } from "./index";

/**
 * The user's open accounts as the import screens show them: name, type, and
 * the last four digits only, as on the Accounts screen. No balance.
 */
export function importAccounts(
  records: readonly FinancialAccountRecord[],
): OnboardingAccount[] {
  const typeLabels = new Map(
    accountTypeOptions().map((option) => [option.value, option.label]),
  );
  return records
    .filter((account) => account.closedAt === null)
    .map((account) => ({
      id: account.id,
      name: account.name,
      accountType: account.accountType,
      role: account.role,
      typeLabel: typeLabels.get(account.accountType) ?? account.accountType,
      masked: account.maskedIdentifier
        ? `•••• ${account.maskedIdentifier}`
        : null,
      lastFour: account.maskedIdentifier,
    }));
}
