"use client";

import { useState } from "react";
import { Button, Flash, Heading, Text } from "@primer/react";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckCircleIcon,
  CopyIcon,
  SyncIcon,
} from "@primer/octicons-react";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Eyebrow } from "@/components/ui/eyebrow";
import { FinancialMetric } from "@/components/ui/financial-metric";
import {
  formatMonth,
  plural,
  type OnboardingAccount,
  type PreparedStatements,
  type ReviewDecision,
  type ReviewItem,
  type StatementAnalysis,
} from "@/features/onboarding";
import { formatIsoDate } from "@/lib/dates/format";
import { ReviewItemCard, type DecideOptions } from "./review-item";
import styles from "./import.module.css";
import setupStyles from "../setup.module.css";

/** How many open items show before "Show more". */
const PAGE = 25;

interface CheckStepProps {
  accounts: OnboardingAccount[];
  /** Null while the statements are being read. */
  prepared: PreparedStatements | null;
  analysis: StatementAnalysis | null;
  statementCount: number;
  onDecide: (
    item: ReviewItem,
    decision: ReviewDecision | null,
    options: DecideOptions,
  ) => void;
  onBack: () => void;
  onContinue: () => void;
  /** Onboarding goes on to Your spending; the Imports page saves here. */
  continueLabel?: string;
  /** The continue action is running (saving an import). */
  continuing?: boolean;
  error?: string | null;
}

function Head({ lede }: { lede: string }) {
  return (
    <div className={setupStyles.stepHead}>
      <Eyebrow>Import statements</Eyebrow>
      <Heading as="h1" className={setupStyles.stepTitle}>
        Check transactions
      </Heading>
      <Text as="p" className={setupStyles.stepLede}>
        {lede}
      </Text>
    </div>
  );
}

/** §5 step 5: what was read, what was matched, and what needs the user. */
export function CheckStep({
  accounts,
  prepared,
  analysis,
  statementCount,
  onDecide,
  onBack,
  onContinue,
  continueLabel = "See your spending",
  continuing = false,
  error = null,
}: CheckStepProps) {
  const [shown, setShown] = useState(PAGE);
  const names = new Map(
    accounts.map((a) => [
      a.id.toLowerCase(),
      a.masked ? `${a.name} (${a.masked})` : a.name,
    ]),
  );
  const accountName = (id: string) => names.get(id.toLowerCase()) ?? "Account";

  const back = (
    <Button variant="invisible" leadingVisual={ArrowLeftIcon} onClick={onBack}>
      Back
    </Button>
  );

  if (!prepared || !analysis) {
    return (
      <div className={setupStyles.stepEnter}>
        <Head lede="Matching transfers and card payments, and finding what needs your review." />
        <div aria-live="polite">
          <EmptyState
            variant="outlined"
            icon={SyncIcon}
            title="Reading your statements"
            description={`Reading ${plural(statementCount, "statement", "statements")} on this device. Nothing is uploaded.`}
          />
        </div>
        <div className={setupStyles.navButtons}>{back}</div>
      </div>
    );
  }

  const { summary, queue, months } = analysis;
  if (prepared.rows.length === 0) {
    return (
      <div className={setupStyles.stepEnter}>
        <Head lede="Nothing new was found in these statements." />
        <EmptyState
          variant="outlined"
          icon={CopyIcon}
          title="Every transaction is already here"
          description={`All ${plural(summary.rowsRead, "transaction", "transactions")} are duplicates, pending, or already saved, so there is nothing to add. Go back to add other statements.`}
        />
        <div className={setupStyles.navButtons}>{back}</div>
      </div>
    );
  }

  const open = queue.filter((item) => !item.resolved);
  const done = queue.filter((item) => item.resolved);
  const sameMerchant = (item: ReviewItem) =>
    item.merchantKey === ""
      ? 0
      : open.filter(
          (other) =>
            other.key !== item.key &&
            other.kind === item.kind &&
            other.merchantKey === item.merchantKey,
        ).length;
  const decide =
    (item: ReviewItem) =>
    (decision: ReviewDecision | null, options: DecideOptions) =>
      onDecide(item, decision, options);

  const metrics: Array<[string, number]> = [
    ["Transactions read", summary.rowsRead],
    ["Duplicates skipped", summary.duplicatesSkipped],
    ["Transfers matched", summary.transfersMatched],
    ["Card and loan payments matched", summary.cardPaymentsMatched],
    ["Refunds matched", summary.refundsMatched],
    ["To review", summary.toReview],
  ];

  return (
    <div className={setupStyles.stepEnter}>
      <Head lede="Transfers between your accounts and card payments are matched, so they aren't counted as spending. Tell us about anything we couldn't place." />

      <ul className={styles.metricGrid} aria-label="What was read">
        {metrics.map(([label, value]) => (
          <Card as="li" key={label} padding="medium" className={styles.metric}>
            <span className={styles.metricLabel}>{label}</span>
            <FinancialMetric size="medium">
              {value.toLocaleString("en-US")}
            </FinancialMetric>
          </Card>
        ))}
      </ul>
      {summary.pendingLeftOut > 0 ? (
        <p className={styles.summary}>
          {plural(
            summary.pendingLeftOut,
            "pending transaction",
            "pending transactions",
          )}{" "}
          left out: they may still change. Import them once they post.
        </p>
      ) : null}
      {prepared.ledgerCheckFailed ? (
        <Flash variant="warning" className={styles.flash}>
          We couldn&apos;t check for transactions you&apos;ve already saved. Any
          already saved will be skipped when you save.
        </Flash>
      ) : null}

      <section className={styles.section} aria-labelledby="coverage-heading">
        <Heading as="h2" id="coverage-heading" className={styles.sectionTitle}>
          Months covered
        </Heading>
        <Card padding="none">
          <ul className={styles.accountList}>
            {prepared.coverage.map((coverage) => (
              <li key={coverage.accountId} className={styles.accountRow}>
                <span className={styles.accountName}>
                  {accountName(coverage.accountId)}
                </span>
                <span className={styles.accountMeta}>
                  {formatIsoDate(coverage.start)} –{" "}
                  {formatIsoDate(coverage.end)}
                </span>
              </li>
            ))}
          </ul>
        </Card>
        <p className={styles.summary}>
          {months.complete.length > 0
            ? `Complete months, used for averages: ${months.complete.map(formatMonth).join(", ")}.`
            : "No month is covered from start to end by every statement, so no amounts can be suggested. You can still enter your own."}
          {months.partial.length > 0
            ? ` Partial, shown but not averaged: ${months.partial.map(formatMonth).join(", ")}.`
            : ""}
        </p>
        {analysis.gaps.length > 0 ? (
          <Flash variant="warning" className={styles.flash}>
            <ul className={styles.flashList}>
              {analysis.gaps.map((gap) => (
                <li key={`${gap.accountId}-${gap.from}`}>
                  {accountName(gap.accountId)} has no transactions from{" "}
                  {formatIsoDate(gap.from)} to {formatIsoDate(gap.to)}. A
                  statement may be missing.
                </li>
              ))}
            </ul>
          </Flash>
        ) : null}
      </section>

      <section className={styles.section} aria-labelledby="review-heading">
        <Heading as="h2" id="review-heading" className={styles.sectionTitle}>
          To review
        </Heading>
        {open.length === 0 ? (
          <EmptyState
            icon={CheckCircleIcon}
            title={queue.length === 0 ? "Nothing to review" : "All reviewed"}
            description="Every transaction has a place."
          />
        ) : (
          <>
            <ul className={styles.reviewList}>
              {open.slice(0, shown).map((item) => (
                <ReviewItemCard
                  key={item.key}
                  item={item}
                  accountName={accountName(item.accountId)}
                  sameMerchantCount={sameMerchant(item)}
                  onDecide={decide(item)}
                />
              ))}
            </ul>
            {open.length > shown ? (
              <Button
                variant="invisible"
                onClick={() => setShown(shown + PAGE)}
                className={styles.addButton}
              >
                Show {Math.min(PAGE, open.length - shown)} more
              </Button>
            ) : null}
          </>
        )}
        {done.length > 0 ? (
          <details className={styles.disclosure}>
            <summary>Reviewed ({done.length})</summary>
            <ul className={styles.reviewList}>
              {done.map((item) => (
                <ReviewItemCard
                  key={item.key}
                  item={item}
                  accountName={accountName(item.accountId)}
                  sameMerchantCount={0}
                  onDecide={decide(item)}
                />
              ))}
            </ul>
          </details>
        ) : null}
      </section>

      {open.length > 0 ? (
        <p className={styles.summary}>
          You can continue now. {plural(open.length, "item", "items")} still to
          review {open.length === 1 ? "is" : "are"} left out of your spending
          and the suggestions, and saved as needing review.
        </p>
      ) : null}
      {error ? (
        <Flash variant="danger" className={styles.flash}>
          {error}
        </Flash>
      ) : null}

      <div className={setupStyles.navButtons}>
        {back}
        <Button
          variant="primary"
          trailingVisual={ArrowRightIcon}
          onClick={onContinue}
          loading={continuing}
        >
          {continueLabel}
        </Button>
      </div>
    </div>
  );
}
