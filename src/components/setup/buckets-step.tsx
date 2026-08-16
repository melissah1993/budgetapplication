"use client";

import { useMemo } from "react";
import { Button, Heading, Text, Label } from "@primer/react";
import {
  MeterIcon,
  PlusIcon,
  ArrowRightIcon,
  ArrowLeftIcon,
  InfoIcon,
} from "@primer/octicons-react";
import { BucketRow } from "./bucket-row";
import {
  type Bucket,
  PURPOSE_LABELS,
  PURPOSE_ORDER,
  PURPOSE_VARIANT,
  SPENDING_TYPE_LABELS,
  formatUSD,
  nextId,
  sumByPurpose,
} from "./setup-types";
import styles from "./setup.module.css";

interface BucketsStepProps {
  buckets: Bucket[];
  onChange: (buckets: Bucket[]) => void;
  onBack: () => void;
  onContinue: () => void;
}

export function BucketsStep({
  buckets,
  onChange,
  onBack,
  onContinue,
}: BucketsStepProps) {
  const selected = useMemo(() => buckets.filter((b) => b.selected), [buckets]);
  const totals = useMemo(() => sumByPurpose(selected), [selected]);

  function patchBucket(id: string, patch: Partial<Bucket>) {
    onChange(buckets.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  }

  function removeBucket(id: string) {
    onChange(buckets.filter((b) => b.id !== id));
  }

  function addCustomBucket() {
    const fresh: Bucket = {
      id: nextId("bucket"),
      name: "",
      monthlyTarget: 0,
      purpose: "spending",
      spendingType: "discretionary",
      limitMode: "none",
      custom: true,
      selected: true,
    };
    onChange([...buckets, fresh]);
  }

  return (
    <div className={`${styles.panel} ${styles.stepEnter}`}>
      <div className={styles.stepHead}>
        <span className={styles.stepHeadIcon}>
          <MeterIcon size={22} />
        </span>
        <div>
          <Text size="small" weight="semibold" className={styles.eyebrow}>
            Step 2 of 4
          </Text>
          <Heading as="h1" variant="medium">
            Set up your budget buckets
          </Heading>
          <Text
            as="p"
            style={{ color: "var(--fgColor-muted)", marginTop: "0.25rem" }}
          >
            Choose how you want to organize each month and set a monthly target.
            Pick a purpose &mdash; Spending, Savings, or Debt. Savings and Debt
            buckets are what fund your goals in the next step.
          </Text>
        </div>
      </div>

      <div className={styles.bucketList}>
        {buckets.map((bucket) => (
          <BucketRow
            key={bucket.id}
            bucket={bucket}
            onChange={(patch) => patchBucket(bucket.id, patch)}
            onRemove={() => removeBucket(bucket.id)}
          />
        ))}
      </div>

      <Button
        variant="invisible"
        leadingVisual={PlusIcon}
        onClick={addCustomBucket}
        style={{ marginTop: "1rem" }}
      >
        Add custom bucket
      </Button>

      {selected.length === 0 ? (
        <div className={styles.empty} style={{ marginTop: "1rem" }}>
          <InfoIcon size={20} />
          <Text weight="semibold">No buckets selected yet</Text>
          <Text size="small">
            Select at least one bucket, or continue and add them later.
          </Text>
        </div>
      ) : null}

      <div className={styles.summaryBar}>
        <div className={styles.summaryStats}>
          <div className={styles.summaryStat}>
            <Text size="small" style={{ color: "var(--fgColor-muted)" }}>
              Monthly allocation
            </Text>
            <span className={styles.summaryValue}>
              {formatUSD(totals.total)}
            </span>
          </div>
          <div
            className={styles.summaryStat}
            style={{ justifyContent: "center" }}
          >
            <Text size="small" style={{ color: "var(--fgColor-muted)" }}>
              By purpose
            </Text>
            <div
              style={{
                display: "flex",
                gap: "0.375rem",
                flexWrap: "wrap",
                marginTop: "0.25rem",
              }}
            >
              {PURPOSE_ORDER.filter((p) => totals[p] > 0).map((p) => (
                <Label key={p} variant={PURPOSE_VARIANT[p]}>
                  {PURPOSE_LABELS[p]} {formatUSD(totals[p])}
                </Label>
              ))}
            </div>
            {totals.spending > 0 ? (
              <Text
                size="small"
                style={{ color: "var(--fgColor-muted)", marginTop: "0.375rem" }}
              >
                {SPENDING_TYPE_LABELS.essential} {formatUSD(totals.essential)}
                {" · "}
                {SPENDING_TYPE_LABELS.discretionary}{" "}
                {formatUSD(totals.discretionary)}
              </Text>
            ) : null}
          </div>
        </div>

        <div className={styles.navButtons}>
          <Button
            variant="invisible"
            leadingVisual={ArrowLeftIcon}
            onClick={onBack}
          >
            Back
          </Button>
          <Button
            variant="primary"
            trailingVisual={ArrowRightIcon}
            onClick={onContinue}
          >
            Continue to goals
          </Button>
        </div>
      </div>
    </div>
  );
}
