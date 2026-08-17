import { z } from "zod";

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

export const GOAL_TYPES = [
  "emergency_fund",
  "debt_payoff",
  "promo_payoff",
  "sinking_fund",
  "future_purchase",
  "retirement",
  "investment",
  "travel",
  "home_maintenance",
  "custom",
] as const;

export const SAVINGS_FUNDED_GOAL_TYPES = [
  "emergency_fund",
  "sinking_fund",
  "future_purchase",
  "travel",
  "home_maintenance",
] as const;

export const DEBT_FUNDED_GOAL_TYPES = ["debt_payoff", "promo_payoff"] as const;

export const BUCKET_TYPES = [
  "essential",
  "discretionary",
  "debt",
  "savings",
  "goal",
] as const;

const savingsFundedGoalTypeSet = new Set<string>(SAVINGS_FUNDED_GOAL_TYPES);
const debtFundedGoalTypeSet = new Set<string>(DEBT_FUNDED_GOAL_TYPES);

export const bucketFundedGoalLinkSchema = z
  .object({
    bucketType: z.enum(BUCKET_TYPES),
    goalType: z.enum(GOAL_TYPES),
    fundedGoalId: z.string().uuid(),
  })
  .superRefine((value, ctx) => {
    if (value.bucketType === "savings") {
      if (!savingsFundedGoalTypeSet.has(value.goalType)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            "A savings bucket may only fund goals of type emergency_fund, sinking_fund, future_purchase, travel, or home_maintenance.",
        });
      }
      return;
    }
    if (value.bucketType === "debt") {
      if (!debtFundedGoalTypeSet.has(value.goalType)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            "A debt bucket may only fund goals of type debt_payoff or promo_payoff.",
        });
      }
      return;
    }
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message:
        "Only savings and debt buckets may fund a goal. Essential, discretionary, and goal buckets cannot set funded_goal_id.",
    });
  });

export const aprRatePointSchema = z.object({
  aprBasisPoints: basisPointsSchema,
  effectiveAt: z.string().min(10),
});

export const payoffProjectionInputSchema = z.object({
  balanceCents: centsSchema,
  currentAprBasisPoints: basisPointsSchema,
  aprHistory: z.array(aprRatePointSchema),
  paymentCentsPerPeriod: centsSchema,
  periodDays: z.number().int().positive(),
  asOfDate: isoDateSchema,
  maxPeriods: z.number().int().positive().optional(),
});

export const goalTrajectoryInputSchema = z.object({
  goalId: z.string().min(1),
  goalType: z.enum(GOAL_TYPES),
  targetCents: centsSchema,
  currentFundedCents: centsSchema,
  targetDate: isoDateSchema.nullable(),
  fundingRateCentsPerPeriod: centsSchema,
  periodDays: z.number().int().positive(),
  asOfDate: isoDateSchema,
  debt: z
    .object({
      balanceCents: centsSchema,
      currentAprBasisPoints: basisPointsSchema,
      aprHistory: z.array(aprRatePointSchema),
    })
    .optional(),
});
