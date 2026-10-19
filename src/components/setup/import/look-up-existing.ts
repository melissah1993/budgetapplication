import type { ExistingHashesLookup } from "@/features/onboarding";
import { IMPORT_MAX_ROWS } from "@/lib/validation/import";
import { existingImportHashesAction } from "@/server/actions/imports";

/**
 * Asks the server which hashes it already has, in chunks it accepts. Only
 * hashes and an account id leave the device (statement-onboarding.md §2).
 * A failure is reported, not fatal: saving skips rows the ledger already has.
 */
export const lookUpExisting: ExistingHashesLookup = async (
  accountId,
  hashes,
) => {
  const found: string[] = [];
  try {
    for (let i = 0; i < hashes.length; i += IMPORT_MAX_ROWS) {
      const result = await existingImportHashesAction({
        accountId,
        hashes: hashes.slice(i, i + IMPORT_MAX_ROWS),
      });
      if (!result.ok) return null;
      found.push(...result.existing);
    }
    return found;
  } catch {
    return null;
  }
};
