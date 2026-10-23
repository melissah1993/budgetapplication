import { z } from "@/lib/validation/zod";
import { DEBT_TYPES } from "@/domain/debt/record";
import {
  parseDollarsToCents,
  parsePercentToBasisPoints,
} from "@/lib/money/parse";

export const DEBT_NAME_MAX_LENGTH = 80;
/** $50,000,000.00. Stays inside a safe integer when stored as a number. */
export const DEBT_MAX_CENTS = 5_000_000_000n;
/** 1,000.00%. */
export const DEBT_MAX_APR_BASIS_POINTS = 100_000;

const TOO_LARGE = "That amount is larger than Mission Control supports.";
const AMOUNT = "Enter an amount, such as 2400 or 75.00.";

const centsSchema = (allowZero: boolean) =>
  z.string().transform((value, ctx) => {
    const cents = parseDollarsToCents(value);
    if (cents === null || (!allowZero && cents === 0n)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: AMOUNT });
      return z.NEVER;
    }
    if (cents > DEBT_MAX_CENTS) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: TOO_LARGE });
      return z.NEVER;
    }
    return cents;
  });

const aprSchema = z.string().transform((value, ctx) => {
  const basisPoints = parsePercentToBasisPoints(value);
  if (basisPoints === null || basisPoints < 0n) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Enter an APR, such as 19.99.",
    });
    return z.NEVER;
  }
  if (basisPoints > BigInt(DEBT_MAX_APR_BASIS_POINTS)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "That APR is larger than Mission Control supports.",
    });
    return z.NEVER;
  }
  return Number(basisPoints);
});

export const debtFormSchema = z
  .object({
    id: z.string().uuid().nullable(),
    name: z
      .string()
      .trim()
      .min(1, "Enter a name, such as Store card.")
      .max(
        DEBT_NAME_MAX_LENGTH,
        `Use ${DEBT_NAME_MAX_LENGTH} characters or fewer.`,
      ),
    debtType: z.enum(DEBT_TYPES),
    balance: centsSchema(true),
    minimumPayment: centsSchema(true),
    apr: aprSchema,
    effectiveOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date."),
    accountId: z.string().uuid().nullable(),
    markPaid: z.boolean(),
  })
  .superRefine((form, ctx) => {
    if (form.markPaid && form.balance !== 0n) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["markPaid"],
        message: "A debt is paid only when its balance is zero.",
      });
    }
  });

export type DebtFormInput = z.input<typeof debtFormSchema>;
export type DebtFormField = keyof DebtFormInput;

export function debtFieldErrors(
  error: z.ZodError,
): Partial<Record<DebtFormField, string>> {
  const fields: Partial<Record<DebtFormField, string>> = {};
  for (const issue of error.issues) {
    const key = issue.path[0];
    if (typeof key === "string" && fields[key as DebtFormField] === undefined) {
      fields[key as DebtFormField] = issue.message;
    }
  }
  return fields;
}
