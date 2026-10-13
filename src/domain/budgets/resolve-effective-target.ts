import type { MoneyCents } from "@/types/finance";

export type CapType = "none" | "soft" | "hard";

export interface PeriodTargetOverride {
  plannedCents: MoneyCents;
  capType: CapType;
}

export interface BucketTargetDefault {
  defaultMonthlyTargetCents: MoneyCents;
  defaultCapType: CapType;
}

export interface EffectiveTarget {
  plannedCents: MoneyCents;
  capType: CapType;
}

/**
 * Effective target for a bucket in a period = the period's target row if
 * one exists, otherwise the bucket default.
 *
 * An explicit 0 in a period row is a real user choice and must not fall
 * through to the bucket default.
 */
export function resolveEffectiveTarget(
  periodTarget: PeriodTargetOverride | null,
  bucketDefault: BucketTargetDefault,
): EffectiveTarget {
  if (periodTarget !== null) {
    return {
      plannedCents: periodTarget.plannedCents,
      capType: periodTarget.capType,
    };
  }

  return {
    plannedCents: bucketDefault.defaultMonthlyTargetCents,
    capType: bucketDefault.defaultCapType,
  };
}
