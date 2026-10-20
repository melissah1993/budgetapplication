import type { ScheduledPaycheck } from "./schedule";

/**
 * Paychecks once they happen (rules.md Paychecks #4; criterion 3.3).
 *
 * A projected payday has no stored row until the user marks it received or
 * skipped. A stored row is keyed by its schedule and the payday it was
 * projected for, so a schedule's dates and its records always line up.
 */

export type PaycheckStatus = "expected" | "received" | "skipped";

export interface PaycheckRecord {
  id: string;
  scheduleId: string;
  /** The projected payday this record settles. */
  expectedOn: string;
  expectedAmountCents: bigint;
  status: PaycheckStatus;
  /** The day the money arrived; set only when received. */
  receivedOn: string | null;
  /** What arrived; set only when received. */
  actualAmountCents: bigint | null;
}

export interface PaycheckInstance {
  scheduleId: string;
  expectedOn: string;
  expectedAmountCents: bigint;
  status: PaycheckStatus;
  receivedOn: string | null;
  actualAmountCents: bigint | null;
  /** Null until the payday has a stored row. */
  recordId: string | null;
}

const key = (scheduleId: string, expectedOn: string) =>
  `${scheduleId}:${expectedOn}`;

/**
 * Projected paydays with what the user recorded about them, plus any
 * record whose payday is no longer projected (the schedule changed after
 * it was marked). Earliest first.
 */
export function paycheckInstances(
  projected: readonly ScheduledPaycheck[],
  records: readonly PaycheckRecord[],
): PaycheckInstance[] {
  const byKey = new Map(
    records.map((r) => [key(r.scheduleId, r.expectedOn), r]),
  );
  const seen = new Set<string>();

  const fromRecord = (r: PaycheckRecord): PaycheckInstance => ({
    scheduleId: r.scheduleId,
    expectedOn: r.expectedOn,
    expectedAmountCents: r.expectedAmountCents,
    status: r.status,
    receivedOn: r.receivedOn,
    actualAmountCents: r.actualAmountCents,
    recordId: r.id,
  });

  const instances: PaycheckInstance[] = projected.map((p) => {
    const k = key(p.scheduleId, p.expectedOn);
    seen.add(k);
    const record = byKey.get(k);
    return record
      ? fromRecord(record)
      : {
          scheduleId: p.scheduleId,
          expectedOn: p.expectedOn,
          expectedAmountCents: p.expectedAmountCents,
          status: "expected",
          receivedOn: null,
          actualAmountCents: null,
          recordId: null,
        };
  });
  for (const record of records) {
    if (!seen.has(key(record.scheduleId, record.expectedOn))) {
      instances.push(fromRecord(record));
    }
  }

  return instances.sort((a, b) =>
    a.expectedOn === b.expectedOn
      ? a.scheduleId.localeCompare(b.scheduleId)
      : a.expectedOn < b.expectedOn
        ? -1
        : 1,
  );
}

/**
 * The first projected payday on or after `onOrAfter` that hasn't been
 * marked received or skipped: the paycheck Safe to Spend still waits for.
 */
export function nextOpenPaycheck(
  projected: readonly ScheduledPaycheck[],
  records: readonly PaycheckRecord[],
  onOrAfter: string,
): ScheduledPaycheck | null {
  const settled = new Set(
    records
      .filter((r) => r.status !== "expected")
      .map((r) => key(r.scheduleId, r.expectedOn)),
  );
  return (
    [...projected]
      .filter((p) => p.expectedOn >= onOrAfter)
      .sort((a, b) => (a.expectedOn < b.expectedOn ? -1 : 1))
      .find((p) => !settled.has(key(p.scheduleId, p.expectedOn))) ?? null
  );
}

/**
 * Pay that has arrived but isn't yet in the spendable balances: received
 * after the balances were last confirmed, and on or before today, at the
 * amount that arrived (rules.md Safe to spend #9).
 *
 * - Expected pay never counts, however close the payday (criterion 3.3).
 * - Pay received on or before the day the balances were confirmed may
 *   already be in them, so it doesn't count: the conservative reading.
 * - With no confirmed balance there is nothing to add to, so nothing counts.
 */
export function confirmedIncomeCents(
  records: readonly PaycheckRecord[],
  input: { balancesConfirmedOn: string | null; today: string },
): bigint {
  const { balancesConfirmedOn, today } = input;
  if (balancesConfirmedOn === null) return 0n;
  return records.reduce(
    (sum, r) =>
      r.status === "received" &&
      r.receivedOn !== null &&
      r.actualAmountCents !== null &&
      r.receivedOn > balancesConfirmedOn &&
      r.receivedOn <= today
        ? sum + r.actualAmountCents
        : sum,
    0n,
  );
}
