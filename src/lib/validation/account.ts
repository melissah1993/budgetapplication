import { z } from "@/lib/validation/zod";
import { accountRoleFitsType } from "@/domain/accounts/account-roles";
import { parseDollarsToCents } from "@/lib/money/parse";

/**
 * Boundary schema for the Accounts form. The balance arrives as typed text
 * and leaves as integer cents; nothing is coerced. Only the last four digits
 * of an account number are ever accepted.
 */

export const ACCOUNT_NAME_MAX_LENGTH = 80;
export const INSTITUTION_MAX_LENGTH = 120;
/** $100,000,000.00 either way — the same ceiling the plan uses. */
export const ACCOUNT_MAX_BALANCE_CENTS = 10_000_000_000n;

export const ACCOUNT_TYPES = [
  "checking",
  "savings",
  "hysa",
  "credit_card",
  "loan",
  "mortgage",
  "investment",
  "retirement",
  "cash",
  "other",
] as const;

export const ACCOUNT_ROLES = [
  "spending",
  "bills",
  "reserve",
  "emergency",
  "external_bill_pay",
  "debt",
  "investment",
] as const;

const BALANCE_MESSAGE = "Enter a balance such as 1250 or -40.25.";

/** Typed text to signed cents. A leading minus is an overdrawn balance. */
const balanceSchema = z.string().transform((value, ctx) => {
  const trimmed = value.trim();
  if (trimmed === "") return null;
  const negative = trimmed.startsWith("-");
  const cents = parseDollarsToCents(negative ? trimmed.slice(1) : trimmed);
  if (cents === null) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: BALANCE_MESSAGE });
    return z.NEVER;
  }
  if (cents > ACCOUNT_MAX_BALANCE_CENTS) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "That amount is larger than Mission Control supports.",
    });
    return z.NEVER;
  }
  return negative ? -cents : cents;
});

export const accountFormSchema = z
  .object({
    /** Null creates an account; an id edits that account. */
    id: z.string().uuid().nullable(),
    name: z
      .string()
      .trim()
      .min(1, "Enter a name.")
      .max(
        ACCOUNT_NAME_MAX_LENGTH,
        `Use ${ACCOUNT_NAME_MAX_LENGTH} characters or fewer.`,
      ),
    accountType: z.enum(ACCOUNT_TYPES),
    role: z.enum(ACCOUNT_ROLES),
    institutionName: z
      .string()
      .trim()
      .max(
        INSTITUTION_MAX_LENGTH,
        `Use ${INSTITUTION_MAX_LENGTH} characters or fewer.`,
      )
      .transform((value) => (value === "" ? null : value)),
    /** Empty, or exactly four digits. Never a full account number. */
    lastFour: z
      .string()
      .trim()
      .refine(
        (value) => value === "" || /^\d{4}$/.test(value),
        "Enter only the last four digits.",
      )
      .transform((value) => (value === "" ? null : value)),
    /**
     * Empty on an edit leaves the balance and its date unchanged. Required
     * when creating an account.
     */
    balance: balanceSchema,
  })
  .superRefine((form, ctx) => {
    if (!accountRoleFitsType(form.role, form.accountType)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["role"],
        message: "That role doesn't fit this type of account.",
      });
    }
    if (form.id === null && form.balance === null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["balance"],
        message: "Enter the current balance. Use 0 if it is empty.",
      });
    }
  });

export type AccountFormInput = z.input<typeof accountFormSchema>;
export type ValidatedAccountForm = z.output<typeof accountFormSchema>;

export type AccountFormField =
  "name" | "accountType" | "role" | "institutionName" | "lastFour" | "balance";

const FIELDS: readonly AccountFormField[] = [
  "name",
  "accountType",
  "role",
  "institutionName",
  "lastFour",
  "balance",
];

const FALLBACK_MESSAGES: Partial<Record<AccountFormField, string>> = {
  accountType: "Choose an account type.",
  role: "Choose what the account is for.",
  balance: BALANCE_MESSAGE,
};

/** The first message per field, ready to show beside that field. */
export function accountFormFieldErrors(
  error: z.ZodError,
): Partial<Record<AccountFormField, string>> {
  const errors: Partial<Record<AccountFormField, string>> = {};
  for (const issue of error.issues) {
    const field = issue.path[0] as AccountFormField;
    if (!FIELDS.includes(field) || errors[field]) continue;
    errors[field] =
      issue.code === z.ZodIssueCode.custom ||
      field === "name" ||
      field === "institutionName"
        ? issue.message
        : (FALLBACK_MESSAGES[field] ?? issue.message);
  }
  return errors;
}
