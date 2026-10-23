/**
 * The note sent after an account is deleted. It names the deletion record
 * and carries no balance, description, or account identifier.
 */
export const DELETION_CONFIRMATION = {
  subject: "Your account has been deleted",
  text: "Your Mission Control account has been deleted. A deletion record was kept with a hash of the account id, the time, and the reason. It does not include balances, descriptions, or account numbers.",
};

/** True when the address is a single line, so it cannot break the SMTP envelope. */
export function isSafeMailbox(address: string): boolean {
  return /^[^\s@]+@[^\s@]+$/.test(address) && !address.includes("\r");
}
