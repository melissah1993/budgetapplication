import { z } from "zod";

export const centsSchema = z.number().int().nonnegative();
export const signedCentsSchema = z.number().int();
export const basisPointsSchema = z.number().int().nonnegative();
export const isoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const isoDateTimeSchema = z.string().datetime({ offset: true });

export const accountBalanceSchema = z.object({
  accountId: z.string().uuid(),
  balanceCents: centsSchema,
  isEmergencySavings: z.boolean(),
  accountType: z.enum(["checking", "savings", "credit_card", "cash", "other"]),
});

export const safeToSpendInputSchema = z.object({
  accounts: z.array(accountBalanceSchema),
  committedBills: z.array(
    z.object({
      id: z.string().uuid(),
      name: z.string(),
      amountCents: centsSchema,
      isCommitted: z.boolean(),
    }),
  ),
  reimbursements: z.array(
    z.object({
      id: z.string().uuid(),
      amountCents: centsSchema,
      status: z.enum(["pending", "received", "cancelled"]),
    }),
  ),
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
