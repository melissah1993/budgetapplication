"use client";

import { useMemo, useState } from "react";
import {
  Button,
  Heading,
  Text,
  Label,
  IconButton,
  SegmentedControl,
  Flash,
  Tooltip,
} from "@primer/react";
import { Blankslate } from "@primer/react/experimental";
import {
  MeterIcon,
  PlusIcon,
  PencilIcon,
  ArchiveIcon,
  HistoryIcon,
  InfoIcon,
} from "@primer/octicons-react";
import {
  type ManagedBucket,
  type BucketType,
  BUCKET_TYPE_LABELS,
  BUCKET_TYPE_ORDER,
  BUCKET_TYPE_VARIANT,
  LIMIT_MODE_LABELS,
  formatUSD,
  buildSeedBuckets,
  makeEmptyBucket,
  totalActiveTarget,
  targetByType,
} from "./budget-model";
import { BudgetFormDialog } from "./budget-form-dialog";
import styles from "./budgets.module.css";

type Filter = "active" | "archived" | "all";
const FILTERS: Filter[] = ["active", "archived", "all"];
const FILTER_LABELS: Record<Filter, string> = {
  active: "Active",
  archived: "Archived",
  all: "All",
};

interface DialogState {
  mode: "create" | "edit";
  bucket: ManagedBucket;
}

export function BudgetsManager() {
  const [buckets, setBuckets] = useState<ManagedBucket[]>(() =>
    buildSeedBuckets(),
  );
  const [filter, setFilter] = useState<Filter>("active");
  const [dialog, setDialog] = useState<DialogState | null>(null);

  const activeCount = buckets.filter((b) => b.active).length;
  const archivedCount = buckets.length - activeCount;

  const filtered = useMemo(() => {
    if (filter === "active") return buckets.filter((b) => b.active);
    if (filter === "archived") return buckets.filter((b) => !b.active);
    return buckets;
  }, [buckets, filter]);

  const groups = useMemo(
    () =>
      BUCKET_TYPE_ORDER.map((type) => ({
        type,
        items: filtered.filter((b) => b.type === type),
      })).filter((g) => g.items.length > 0),
    [filtered],
  );

  function upsert(bucket: ManagedBucket) {
    setBuckets((prev) => {
      const exists = prev.some((b) => b.id === bucket.id);
      return exists
        ? prev.map((b) => (b.id === bucket.id ? bucket : b))
        : [...prev, bucket];
    });
    setDialog(null);
  }

  function toggleActive(id: string) {
    setBuckets((prev) =>
      prev.map((b) => (b.id === id ? { ...b, active: !b.active } : b)),
    );
  }

  const hasBuckets = buckets.length > 0;

  return (
    <div className={styles.page}>
      {/* Header */}
      <header className={styles.header}>
        <div className={styles.headerMain}>
          <span className={styles.headIcon}>
            <MeterIcon size={22} />
          </span>
          <div>
            <Text size="small" weight="semibold" className={styles.eyebrow}>
              Flight Plan
            </Text>
            <Heading as="h1" variant="medium">
              Budgets
            </Heading>
            <Text
              as="p"
              style={{
                color: "var(--fgColor-muted)",
                marginTop: "0.25rem",
                maxWidth: "60ch",
              }}
            >
              The categories you budget for and the target for each one. Set
              monthly targets and optional spending limits per bucket.
            </Text>
          </div>
        </div>
        <div className={styles.headerActions}>
          <Button
            variant="primary"
            leadingVisual={PlusIcon}
            onClick={() =>
              setDialog({ mode: "create", bucket: makeEmptyBucket() })
            }
          >
            New bucket
          </Button>
        </div>
      </header>

      {/* Summary stats */}
      <section className={styles.stats} aria-label="Budget summary">
        <div className={styles.statCard}>
          <span className={styles.statLabel}>Active buckets</span>
          <span className={styles.statValue}>{activeCount}</span>
        </div>
        <div className={styles.statCard}>
          <span className={styles.statLabel}>Total monthly target</span>
          <span className={styles.statValue}>
            {formatUSD(totalActiveTarget(buckets))}
          </span>
        </div>
        <div className={styles.statCard}>
          <span className={styles.statLabel}>Essentials</span>
          <span className={styles.statValue}>
            {formatUSD(targetByType(buckets, "essential"))}
          </span>
        </div>
        <div className={styles.statCard}>
          <span className={styles.statLabel}>Discretionary</span>
          <span className={styles.statValue}>
            {formatUSD(targetByType(buckets, "discretionary"))}
          </span>
        </div>
      </section>

      {/* Buckets list */}
      <section className={styles.panel} aria-label="Budget buckets">
        <div className={styles.panelHead}>
          <div className={styles.panelHeadLeft}>
            <Heading as="h2" variant="small">
              Budget buckets
            </Heading>
            {archivedCount > 0 ? (
              <Label variant="secondary">{archivedCount} archived</Label>
            ) : null}
          </div>
          <div className={styles.filterBar}>
            <SegmentedControl aria-label="Filter buckets" size="small">
              {FILTERS.map((f) => (
                <SegmentedControl.Button
                  key={f}
                  selected={filter === f}
                  onClick={() => setFilter(f)}
                >
                  {FILTER_LABELS[f]}
                </SegmentedControl.Button>
              ))}
            </SegmentedControl>
          </div>
        </div>

        {!hasBuckets ? (
          <Blankslate border={false} spacious>
            <Blankslate.Visual>
              <MeterIcon size={28} />
            </Blankslate.Visual>
            <Blankslate.Heading>No budget buckets yet</Blankslate.Heading>
            <Blankslate.Description>
              Create your first bucket to start mapping out where your money is
              meant to go each month.
            </Blankslate.Description>
            <Blankslate.PrimaryAction
              href="#"
              onClick={(e: React.MouseEvent) => {
                e.preventDefault();
                setDialog({ mode: "create", bucket: makeEmptyBucket() });
              }}
            >
              Create a bucket
            </Blankslate.PrimaryAction>
          </Blankslate>
        ) : groups.length === 0 ? (
          <Blankslate border={false}>
            <Blankslate.Visual>
              <ArchiveIcon size={24} />
            </Blankslate.Visual>
            <Blankslate.Heading>
              {filter === "archived"
                ? "No archived buckets"
                : "Nothing to show"}
            </Blankslate.Heading>
            <Blankslate.Description>
              {filter === "archived"
                ? "Buckets you archive will be kept here for reference."
                : "Try a different filter to see your buckets."}
            </Blankslate.Description>
          </Blankslate>
        ) : (
          groups.map((group) => (
            <BucketGroup
              key={group.type}
              type={group.type}
              items={group.items}
              onEdit={(bucket) => setDialog({ mode: "edit", bucket })}
              onToggleActive={toggleActive}
            />
          ))
        )}
      </section>

      {/* Dashboard integration preview */}
      <DashboardBudgetPreview buckets={buckets} />

      {dialog ? (
        <BudgetFormDialog
          initial={dialog.bucket}
          existing={buckets}
          mode={dialog.mode}
          onSave={upsert}
          onClose={() => setDialog(null)}
        />
      ) : null}
    </div>
  );
}

function BucketGroup({
  type,
  items,
  onEdit,
  onToggleActive,
}: {
  type: BucketType;
  items: ManagedBucket[];
  onEdit: (bucket: ManagedBucket) => void;
  onToggleActive: (id: string) => void;
}) {
  const groupTarget = items
    .filter((b) => b.active)
    .reduce((sum, b) => sum + b.monthlyTarget, 0);

  return (
    <div className={styles.group}>
      <div className={styles.groupHead}>
        <Label variant={BUCKET_TYPE_VARIANT[type]}>
          {BUCKET_TYPE_LABELS[type]}
        </Label>
        <span className={styles.groupTotal}>
          {formatUSD(groupTarget)} / mo
        </span>
      </div>

      {items.map((bucket) => (
        <div
          key={bucket.id}
          className={`${styles.row} ${bucket.active ? "" : styles.rowInactive}`}
        >
          <div className={styles.rowMain}>
            <div className={styles.rowNameLine}>
              <span className={styles.rowName}>{bucket.name}</span>
              {!bucket.active ? (
                <Label variant="secondary">Archived</Label>
              ) : null}
              {bucket.limitMode !== "none" && bucket.limitAmount ? (
                <Label variant={bucket.limitMode === "hard" ? "danger" : "attention"}>
                  {LIMIT_MODE_LABELS[bucket.limitMode]} {formatUSD(bucket.limitAmount)}
                </Label>
              ) : null}
            </div>
            <div className={styles.rowMeta}>
              <span>{BUCKET_TYPE_LABELS[bucket.type]}</span>
            </div>
          </div>

          <div className={styles.rowTarget}>
            {formatUSD(bucket.monthlyTarget)}{" "}
            <span className={styles.rowTargetUnit}>/ mo</span>
          </div>

          <div className={styles.rowActions}>
            <IconButton
              icon={PencilIcon}
              variant="invisible"
              size="small"
              aria-label={`Edit ${bucket.name}`}
              onClick={() => onEdit(bucket)}
            />
            <Tooltip
              text={bucket.active ? "Archive bucket" : "Restore bucket"}
              direction="w"
            >
              <IconButton
                icon={bucket.active ? ArchiveIcon : HistoryIcon}
                variant="invisible"
                size="small"
                aria-label={
                  bucket.active
                    ? `Archive ${bucket.name}`
                    : `Restore ${bucket.name}`
                }
                onClick={() => onToggleActive(bucket.id)}
              />
            </Tooltip>
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Preview of how the Dashboard's "Budget remaining" card derives from this
 * data. Targets are real; spent / remaining depend on transaction import,
 * which is not implemented yet — so they are shown as pending, never faked.
 */
function DashboardBudgetPreview({ buckets }: { buckets: ManagedBucket[] }) {
  const monthlyTarget = totalActiveTarget(buckets);

  return (
    <section className={styles.panel} aria-label="Dashboard integration preview">
      <div className={styles.panelHead}>
        <div className={styles.panelHeadLeft}>
          <Heading as="h2" variant="small">
            Dashboard preview &mdash; Budget remaining card
          </Heading>
        </div>
        <Label variant="accent">
          <InfoIcon size={12} /> Preview
        </Label>
      </div>

      <div className={styles.group} style={{ paddingBottom: "1.25rem" }}>
        <Text as="p" size="small" style={{ color: "var(--fgColor-muted)" }}>
          The dashboard sums the monthly targets of your active buckets. The
          amount actually spent and remaining requires imported transactions.
        </Text>

        <div style={{ marginTop: "1rem" }}>
          <span className={styles.statLabel}>Total monthly budget target</span>
          <div
            style={{
              fontSize: "2rem",
              fontWeight: 600,
              fontVariantNumeric: "tabular-nums",
              color: "var(--fgColor-default)",
              lineHeight: 1.1,
            }}
          >
            {formatUSD(monthlyTarget)}
          </div>
        </div>

        <div className={styles.reserved}>
          {["Spent", "Pending", "Remaining", "Over budget"].map((label) => (
            <div key={label} className={styles.reservedCell}>
              <span className={styles.reservedLabel}>{label}</span>
              <span className={styles.reservedValue}>&mdash;</span>
            </div>
          ))}
        </div>

        <Flash variant="default" style={{ marginTop: "1rem" }}>
          <InfoIcon size={16} /> Spent, pending, and remaining are unavailable
          until transaction import lands in a later sprint.
        </Flash>
      </div>
    </section>
  );
}
