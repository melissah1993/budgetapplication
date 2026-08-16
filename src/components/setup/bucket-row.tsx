"use client";

import { useState } from "react";
import {
  Checkbox,
  TextInput,
  Select,
  IconButton,
  Text,
  Label,
} from "@primer/react";
import { TrashIcon, PencilIcon, CheckIcon } from "@primer/octicons-react";
import {
  type Bucket,
  type BucketPurpose,
  type SpendingType,
  type LimitMode,
  PURPOSE_LABELS,
  PURPOSE_ORDER,
  PURPOSE_VARIANT,
  SPENDING_TYPE_LABELS,
  SPENDING_TYPE_ORDER,
} from "./setup-types";
import styles from "./setup.module.css";

interface BucketRowProps {
  bucket: Bucket;
  onChange: (patch: Partial<Bucket>) => void;
  onRemove: () => void;
}

/**
 * Reusable bucket editing row. Likely to become a shared Mission Control
 * component (also usable on the Budgets management screen).
 *
 * Every bucket has a Purpose (Spending / Savings / Debt). Spending buckets also
 * expose a Spending Type (Essential / Discretionary) and a Limit; Savings and
 * Debt buckets don't need either.
 */
export function BucketRow({ bucket, onChange, onRemove }: BucketRowProps) {
  const [editingName, setEditingName] = useState(bucket.custom && !bucket.name);

  const targetInvalid = bucket.selected && bucket.monthlyTarget < 0;
  const isSpending = bucket.purpose === "spending";

  return (
    <div
      className={`${styles.bucketRow} ${bucket.selected ? styles.selected : ""}`}
    >
      <Checkbox
        checked={bucket.selected}
        onChange={(e) => onChange({ selected: e.target.checked })}
        aria-label={`Include ${bucket.name || "bucket"} in plan`}
      />

      <div className={styles.bucketMain}>
        <div className={styles.bucketNameRow}>
          {editingName ? (
            <TextInput
              value={bucket.name}
              autoFocus
              aria-label="Bucket name"
              placeholder="Bucket name"
              size="small"
              onChange={(e) => onChange({ name: e.target.value })}
              onBlur={() => setEditingName(false)}
              onKeyDown={(e) => {
                if (e.key === "Enter") setEditingName(false);
              }}
            />
          ) : (
            <Text weight="semibold">{bucket.name || "Untitled bucket"}</Text>
          )}
          <Label variant={PURPOSE_VARIANT[bucket.purpose]}>
            {PURPOSE_LABELS[bucket.purpose]}
          </Label>
          {isSpending ? (
            <Label variant="secondary">
              {SPENDING_TYPE_LABELS[bucket.spendingType]}
            </Label>
          ) : null}
          {bucket.custom ? <Label variant="secondary">Custom</Label> : null}
        </div>

        <div className={styles.bucketControls}>
          <div className={styles.field}>
            <span className={styles.fieldLabel}>Monthly target</span>
            <TextInput
              type="number"
              min={0}
              step={10}
              size="small"
              leadingVisual="$"
              trailingVisual="/mo"
              aria-label={`${bucket.name} monthly target`}
              value={
                Number.isFinite(bucket.monthlyTarget) ? bucket.monthlyTarget : 0
              }
              validationStatus={targetInvalid ? "error" : undefined}
              onChange={(e) =>
                onChange({ monthlyTarget: Math.max(0, Number(e.target.value)) })
              }
              style={{ width: "150px" }}
            />
          </div>

          <div className={styles.field}>
            <span className={styles.fieldLabel}>Purpose</span>
            <Select
              size="small"
              aria-label={`${bucket.name} purpose`}
              value={bucket.purpose}
              onChange={(e) =>
                onChange({ purpose: e.target.value as BucketPurpose })
              }
            >
              {PURPOSE_ORDER.map((p) => (
                <Select.Option key={p} value={p}>
                  {PURPOSE_LABELS[p]}
                </Select.Option>
              ))}
            </Select>
          </div>

          {isSpending ? (
            <>
              <div className={styles.field}>
                <span className={styles.fieldLabel}>Spending type</span>
                <Select
                  size="small"
                  aria-label={`${bucket.name} spending type`}
                  value={bucket.spendingType}
                  onChange={(e) =>
                    onChange({ spendingType: e.target.value as SpendingType })
                  }
                >
                  {SPENDING_TYPE_ORDER.map((t) => (
                    <Select.Option key={t} value={t}>
                      {SPENDING_TYPE_LABELS[t]}
                    </Select.Option>
                  ))}
                </Select>
              </div>

              <div className={styles.field}>
                <span className={styles.fieldLabel}>Limit</span>
                <Select
                  size="small"
                  aria-label={`${bucket.name} limit type`}
                  value={bucket.limitMode}
                  onChange={(e) =>
                    onChange({ limitMode: e.target.value as LimitMode })
                  }
                >
                  <Select.Option value="none">No limit</Select.Option>
                  <Select.Option value="soft">Soft limit</Select.Option>
                  <Select.Option value="hard">Hard limit</Select.Option>
                </Select>
              </div>
            </>
          ) : null}
        </div>
      </div>

      <div className={styles.rowActions}>
        <IconButton
          icon={editingName ? CheckIcon : PencilIcon}
          variant="invisible"
          size="small"
          aria-label={editingName ? "Save name" : "Rename bucket"}
          onClick={() => setEditingName((v) => !v)}
        />
        <IconButton
          icon={TrashIcon}
          variant="invisible"
          size="small"
          aria-label={`Remove ${bucket.name}`}
          onClick={onRemove}
        />
      </div>
    </div>
  );
}
