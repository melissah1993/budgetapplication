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
  type BucketType,
  BUCKET_TYPE_LABELS,
  BUCKET_TYPE_ORDER,
  BUCKET_TYPE_VARIANT,
  formatUSD,
  nextId,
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

  const totalsByType = useMemo(() => {
    const totals: Record<BucketType, number> = {
      essential: 0,
      discretionary: 0,
      savings: 0,
      debt: 0,
    };
    for (const b of selected) totals[b.type] += b.monthlyTarget || 0;
    return totals;
  }, [selected]);

  const monthlyTotal = useMemo(
    () => selected.reduce((sum, b) => sum + (b.monthlyTarget || 0), 0),
    [selected],
  );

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
      type: "discretionary",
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
            Choose how you want to organize spending and set a monthly target
            for each. These are starting suggestions &mdash; keep what fits,
            change the rest.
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
              Monthly total
            </Text>
            <span className={styles.summaryValue}>
              {formatUSD(monthlyTotal)}
            </span>
          </div>
          <div
            className={styles.summaryStat}
            style={{ justifyContent: "center" }}
          >
            <Text size="small" style={{ color: "var(--fgColor-muted)" }}>
              Active buckets
            </Text>
            <div
              style={{
                display: "flex",
                gap: "0.375rem",
                flexWrap: "wrap",
                marginTop: "0.25rem",
              }}
            >
              {BUCKET_TYPE_ORDER.filter((t) => totalsByType[t] > 0).map((t) => (
                <Label key={t} variant={BUCKET_TYPE_VARIANT[t]}>
                  {BUCKET_TYPE_LABELS[t]} {formatUSD(totalsByType[t])}
                </Label>
              ))}
              {selected.length === 0 ? (
                <Text size="small">{selected.length}</Text>
              ) : null}
            </div>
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
