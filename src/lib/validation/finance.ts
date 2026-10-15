import { z } from "@/lib/validation/zod";

export const centsSchema = z.bigint().nonnegative();
export const signedCentsSchema = z.bigint();
export const basisPointsSchema = z.number().int().nonnegative();
export const isoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const isoDateTimeSchema = z.string().datetime({ offset: true });

export const accountBalanceSchema = z.object({
  accountId: z.string().uuid(),
  balanceCents: centsSchema,
  isEmergencySavings: z.boolean(),
  accountType: z.enum([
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
  ]),
});

export const safeToSpendObligationSchema = z.object({
  id: z.string().uuid(),
  label: z.string().min(1),
  amountCents: centsSchema,
  dueDate: isoDateSchema.optional(),
});

export const safeToSpendInputSchema = z.object({
  horizonStart: isoDateTimeSchema,
  horizonEnd: isoDateTimeSchema,
  accounts: z.array(accountBalanceSchema),
  confirmedIncomeCents: centsSchema,
  committedBills: z.array(safeToSpendObligationSchema),
  committedMinimumDebtPayments: z.array(safeToSpendObligationSchema),
  committedExtraDebtPayments: z.array(safeToSpendObligationSchema),
  committedSavings: z.array(safeToSpendObligationSchema),
  committedGoalContributions: z.array(safeToSpendObligationSchema),
  requiredCashBufferCents: centsSchema,
  pendingAuthorizationsCents: centsSchema,
  emergencyWithdrawalCents: centsSchema.optional(),
});

export const paycheckAllocationInputSchema = z.object({
  paycheckId: z.string().uuid(),
  paycheckAmountCents: centsSchema,
  allocations: z.array(
    z.object({
      label: z.string().min(1),
      amountCents: centsSchema,
      recurringBillId: z.string().uuid().optional(),
    }),
  ),
});

export const debtPaymentInputSchema = z.object({
  totalPaymentCents: centsSchema,
  minimumPaymentCents: centsSchema,
});
