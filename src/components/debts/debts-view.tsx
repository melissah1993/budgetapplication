"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button, Flash } from "@primer/react";
import { CreditCardIcon, PencilIcon, PlusIcon } from "@primer/octicons-react";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  DEBTS_DESCRIPTION,
  emptyDebtForm,
  emptyPromotionForm,
  type DebtFormValues,
  type DebtView,
  type DebtsViewModel,
  type PromotionFormValues,
} from "@/features/debts";
import { setDebtActiveAction } from "@/server/actions/debts";
import { DebtDialog } from "./debt-dialog";
import { PromotionDialog } from "./promotion-dialog";
import styles from "./debts.module.css";

export function DebtsView({ debts, accountOptions, today }: DebtsViewModel) {
  const [editing, setEditing] = useState<DebtFormValues | null>(null);
  const [promotion, setPromotion] = useState<{
    debtName: string;
    form: PromotionFormValues;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const router = useRouter();

  const addButton = (
    <Button
      variant="primary"
      leadingVisual={PlusIcon}
      onClick={() => setEditing(emptyDebtForm(today))}
    >
      Add debt
    </Button>
  );

  function setActive(debt: DebtView, active: boolean) {
    setError(null);
    setPendingId(debt.id);
    startTransition(async () => {
      const result = await setDebtActiveAction(debt.id, active);
      setPendingId(null);
      if (result.ok) router.refresh();
      else setError(result.error);
    });
  }

  return (
    <>
      <PageHeader
        title="Debts"
        description={DEBTS_DESCRIPTION}
        actions={addButton}
      />
      <p className={styles.caption}>
        An active minimum payment is reserved from Safe to Spend. Linking a card
        or loan means that account&apos;s bills are covered by the minimum, so
        they are not reserved as well. A deferred-interest balance is flagged at
        90, 60, 30, 14, and 7 days before it expires.
      </p>
      {error ? <Flash variant="danger">{error}</Flash> : null}
      {debts.length === 0 ? (
        <EmptyState
          icon={CreditCardIcon}
          variant="outlined"
          title="No debts yet"
          description="Add a card, loan, or other balance with its minimum payment and APR."
          action={addButton}
        />
      ) : (
        <ul className={styles.list}>
          {debts.map((debt) => (
            <li key={debt.id}>
              <Card>
                <div className={styles.row}>
                  <div>
                    <h2 className={styles.name}>{debt.name}</h2>
                    <p className={styles.meta}>
                      {debt.typeLabel} · {debt.balanceLabel} owed ·{" "}
                      {debt.minimumLabel} minimum · {debt.aprLabel} APR
                      {debt.accountLabel ? ` · ${debt.accountLabel}` : ""}
                    </p>
                    {debt.payoffLabel ? (
                      <p className={styles.meta}>{debt.payoffLabel}</p>
                    ) : null}
                    {debt.earlierRates.length > 0 ? (
                      <p className={styles.meta}>
                        Earlier rates kept:{" "}
                        {debt.earlierRates
                          .map(
                            (rate) =>
                              `${rate.aprLabel} from ${rate.effectiveOn}`,
                          )
                          .join("; ")}
                      </p>
                    ) : null}
                    {debt.scheduledRates.length > 0 ? (
                      <p className={styles.meta}>
                        Scheduled rates:{" "}
                        {debt.scheduledRates
                          .map(
                            (rate) =>
                              `${rate.aprLabel} from ${rate.effectiveOn}`,
                          )
                          .join("; ")}
                      </p>
                    ) : null}
                    {debt.promotions.map((promo) => (
                      <div key={promo.id} className={styles.promo}>
                        <p className={styles.meta}>
                          {promo.warningLabel ?? promo.balanceLabel}
                        </p>
                        {promo.warningLabel ? (
                          <StatusBadge status={promo.warningStatus}>
                            {promo.warningBadge}
                          </StatusBadge>
                        ) : null}
                        <Button
                          onClick={() =>
                            setPromotion({
                              debtName: debt.name,
                              form: promo.form,
                            })
                          }
                        >
                          Edit {debt.name} balance through {promo.throughLabel}
                        </Button>
                      </div>
                    ))}
                    <div className={styles.actions}>
                      {debt.paid ? (
                        <StatusBadge status="success">Paid</StatusBadge>
                      ) : null}
                      {!debt.active ? (
                        <StatusBadge status="neutral">Paused</StatusBadge>
                      ) : null}
                    </div>
                  </div>
                  <div className={styles.actions}>
                    <Button
                      leadingVisual={PencilIcon}
                      onClick={() => setEditing(debt.form)}
                    >
                      Edit {debt.name}
                    </Button>
                    <Button
                      disabled={pendingId === debt.id}
                      onClick={() => setActive(debt, !debt.active)}
                    >
                      {debt.active
                        ? `Pause ${debt.name}`
                        : `Resume ${debt.name}`}
                    </Button>
                    <Button
                      leadingVisual={PlusIcon}
                      onClick={() =>
                        setPromotion({
                          debtName: debt.name,
                          form: emptyPromotionForm(debt.id),
                        })
                      }
                    >
                      Add promotional balance to {debt.name}
                    </Button>
                  </div>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
      {editing ? (
        <DebtDialog
          initial={editing}
          accountOptions={accountOptions}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            router.refresh();
          }}
        />
      ) : null}
      {promotion ? (
        <PromotionDialog
          initial={promotion.form}
          debtName={promotion.debtName}
          onClose={() => setPromotion(null)}
          onSaved={() => {
            setPromotion(null);
            router.refresh();
          }}
        />
      ) : null}
    </>
  );
}
