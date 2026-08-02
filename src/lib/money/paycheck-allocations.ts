import type { PaycheckAllocationInput } from "@/types/finance";
import { paycheckAllocationInputSchema } from "@/lib/validation/finance";

export interface PaycheckAllocationValidation {
  isValid: boolean;
  totalAllocatedCents: number;
  remainingCents: number;
  errors: string[];
}

export function validatePaycheckAllocations(
  input: PaycheckAllocationInput,
): PaycheckAllocationValidation {
  paycheckAllocationInputSchema.parse(input);

  const totalAllocatedCents = input.allocations.reduce(
    (sum, allocation) => sum + allocation.amountCents,
    0,
  );
  const remainingCents = input.paycheckAmountCents - totalAllocatedCents;
  const errors: string[] = [];

  if (totalAllocatedCents > input.paycheckAmountCents) {
    errors.push("Allocations exceed paycheck amount.");
  }

  if (input.allocations.length === 0) {
    errors.push("At least one allocation is recommended for planning.");
  }

  return {
    isValid: errors.length === 0,
    totalAllocatedCents,
    remainingCents,
    errors,
  };
}
