/**
 * What `delete_own_account` returns. A wrong password and a locked window
 * are statuses, not errors, so the failed attempt the function records is
 * not rolled back.
 */
export type AccountDeletionStatus =
  "deleted" | "password_mismatch" | "too_many_attempts";

/** The message for anything but "deleted". Never echoes the password. */
export function accountDeletionError(status: string | null): string {
  if (status === "password_mismatch") return "That password does not match.";
  if (status === "too_many_attempts") {
    return "Too many attempts. Try again in 15 minutes.";
  }
  return "Could not delete the account. Nothing was removed.";
}
