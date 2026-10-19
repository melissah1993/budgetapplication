"use client";

import { useId, useState } from "react";
import { Button, Checkbox, FormControl, Select } from "@primer/react";
import { Card } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";
import { FinancialMetric } from "@/components/ui/financial-metric";
import {
  CATEGORIES,
  type CategoryKey,
} from "@/domain/categorization/categories";
import {
  DECISION_LABELS,
  DECISIONS_FOR,
  decisionNeedsCategory,
  formatMoney,
  type ReviewDecision,
  type ReviewItem,
  type ReviewKind,
} from "@/features/onboarding";
import { formatIsoDate } from "@/lib/dates/format";
import { CategorySelect } from "./category-select";
import styles from "./import.module.css";

const QUESTIONS: Record<ReviewKind, string> = {
  inflow: "Money came in that isn't clearly pay. What is it?",
  transfer_out:
    "This looks like a transfer to an account you haven't imported. What is it?",
  card_payment:
    "This looks like a card payment, but that card's statement isn't here, so its purchases can't be counted.",
  cash: "A cash withdrawal. It isn't counted until you say what it was.",
  uncategorized: "A purchase over $100 with no category.",
};

/** Wording that reads better for one kind than the generic label. */
const KIND_LABELS: Partial<
  Record<ReviewKind, Partial<Record<ReviewDecision["kind"], string>>>
> = {
  cash: {
    spending: "Cash spending",
    transfer: "Not spending — it went into another account",
  },
  card_payment: { card_payment: "Yes, a card payment" },
};

function labelFor(kind: ReviewKind, decision: ReviewDecision["kind"]) {
  return KIND_LABELS[kind]?.[decision] ?? DECISION_LABELS[decision];
}

export interface DecideOptions {
  allFromMerchant: boolean;
  remember: boolean;
}

interface ReviewItemCardProps {
  item: ReviewItem;
  accountName: string;
  /** Other unresolved items of the same kind from this merchant. */
  sameMerchantCount: number;
  onDecide: (decision: ReviewDecision | null, options: DecideOptions) => void;
}

function describe(item: ReviewItem): string {
  if (item.kind === "uncategorized") {
    return item.categoryKey ? CATEGORIES[item.categoryKey].label : "";
  }
  if (!item.decision) return "";
  const label = labelFor(item.kind, item.decision.kind);
  return "categoryKey" in item.decision && item.kind !== "cash"
    ? `${label} · ${CATEGORIES[item.decision.categoryKey].label}`
    : label;
}

/** One row the user decides (§5 step 5). Nothing is applied until "Save answer". */
export function ReviewItemCard({
  item,
  accountName,
  sameMerchantCount,
  onDecide,
}: ReviewItemCardProps) {
  const id = useId();
  const options = DECISIONS_FOR[item.kind];
  const [changing, setChanging] = useState(false);
  const editing = !item.resolved || changing;
  const [kind, setKind] = useState<ReviewDecision["kind"] | "">(
    item.decision?.kind ?? (options.length === 1 ? options[0]! : ""),
  );
  const [category, setCategory] = useState<CategoryKey | null>(
    item.decision && "categoryKey" in item.decision
      ? item.decision.categoryKey
      : item.categoryKey,
  );
  const [allFromMerchant, setAllFromMerchant] = useState(false);
  const [remember, setRemember] = useState(false);

  const needsCategory =
    kind !== "" && decisionNeedsCategory(kind) && item.kind !== "cash";
  const complete = kind !== "" && (!needsCategory || category !== null);

  function save() {
    if (!complete) return;
    let decision: ReviewDecision;
    if (kind === "refund" || kind === "reimbursement" || kind === "spending") {
      decision = {
        kind,
        categoryKey: item.kind === "cash" ? "cash_spending" : category!,
      };
    } else {
      decision = { kind };
    }
    onDecide(decision, {
      allFromMerchant,
      remember: remember && needsCategory,
    });
    setChanging(false);
  }

  return (
    <Card as="li" className={styles.reviewItem}>
      <div className={styles.reviewItemHead}>
        <div className={styles.reviewItemWhat}>
          <span className={styles.reviewMerchant}>{item.rawDescription}</span>
          <span className={styles.accountMeta}>
            {formatIsoDate(item.occurredOn)} · {accountName}
          </span>
        </div>
        <FinancialMetric as="span" size="small">
          {item.direction === "inflow" ? "Money in " : "Money out "}
          {formatMoney(item.amountCents)}
        </FinancialMetric>
      </div>

      {editing ? (
        <div className={styles.reviewForm}>
          <p className={styles.reviewQuestion}>{QUESTIONS[item.kind]}</p>
          <div className={styles.fieldGrid}>
            {options.length > 1 ? (
              <FormControl>
                <FormControl.Label>It is</FormControl.Label>
                <Select
                  block
                  value={kind}
                  onChange={(e) =>
                    setKind(e.target.value as ReviewDecision["kind"] | "")
                  }
                >
                  <Select.Option value="">Choose</Select.Option>
                  {options.map((option) => (
                    <Select.Option key={option} value={option}>
                      {labelFor(item.kind, option)}
                    </Select.Option>
                  ))}
                </Select>
              </FormControl>
            ) : null}
            {needsCategory ? (
              <FormControl>
                <FormControl.Label htmlFor={`${id}-category`}>
                  {kind === "spending" ? "Category" : "For spending on"}
                </FormControl.Label>
                <CategorySelect
                  id={`${id}-category`}
                  value={category}
                  onChange={setCategory}
                />
              </FormControl>
            ) : null}
          </div>
          <div className={styles.reviewOptions}>
            {sameMerchantCount > 0 ? (
              <FormControl layout="horizontal">
                <Checkbox
                  checked={allFromMerchant}
                  onChange={(e) => setAllFromMerchant(e.target.checked)}
                />
                <FormControl.Label>
                  Use this answer for {sameMerchantCount} more from{" "}
                  {item.merchantDisplay}
                </FormControl.Label>
              </FormControl>
            ) : null}
            {needsCategory ? (
              <FormControl layout="horizontal">
                <Checkbox
                  checked={remember}
                  onChange={(e) => setRemember(e.target.checked)}
                />
                <FormControl.Label>
                  Remember this category for {item.merchantDisplay}
                </FormControl.Label>
              </FormControl>
            ) : null}
          </div>
          <div className={styles.sampleActions}>
            <Button size="small" onClick={save} disabled={!complete}>
              Save answer
            </Button>
            {item.resolved ? (
              <Button
                size="small"
                variant="invisible"
                onClick={() => setChanging(false)}
              >
                Cancel
              </Button>
            ) : null}
          </div>
        </div>
      ) : (
        <div className={styles.reviewDone}>
          <StatusBadge status="success">{describe(item)}</StatusBadge>
          <div className={styles.sampleActions}>
            <Button
              size="small"
              variant="invisible"
              onClick={() => setChanging(true)}
            >
              Change
            </Button>
            <Button
              size="small"
              variant="invisible"
              onClick={() => {
                onDecide(null, { allFromMerchant: false, remember: false });
                setKind(options.length === 1 ? options[0]! : "");
                setChanging(false);
              }}
            >
              Clear answer
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}
