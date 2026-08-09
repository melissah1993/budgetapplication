import type { MoneyCents, ReconciliationVariance } from "@/types/finance";

export function buildReconciliationVariance(input: {
  kind: ReconciliationVariance["kind"];
  expectedCents: MoneyCents;
  actualCents: MoneyCents;
  thresholdCents?: MoneyCents;
  references?: Record<string, string>;
}): ReconciliationVariance {
  const varianceCents = input.actualCents - input.expectedCents;
  const threshold = input.thresholdCents ?? 0n;
  const abs = varianceCents < 0n ? -varianceCents : varianceCents;

  return {
    kind: input.kind,
    expectedCents: input.expectedCents,
    actualCents: input.actualCents,
    varianceCents,
    unexplained: abs > threshold,
    references: input.references ?? {},
  };
}

export function summarizeUnexplained(variances: ReconciliationVariance[]): {
  count: number;
  totalAbsVarianceCents: MoneyCents;
} {
  const unexplained = variances.filter((item) => item.unexplained);
  const totalAbsVarianceCents = unexplained.reduce((sum, item) => {
    const abs =
      item.varianceCents < 0n ? -item.varianceCents : item.varianceCents;
    return sum + abs;
  }, 0n);

  return {
    count: unexplained.length,
    totalAbsVarianceCents,
  };
}
