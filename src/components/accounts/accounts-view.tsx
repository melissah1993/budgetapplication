"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button, Flash, IconButton } from "@primer/react";
import {
  ArchiveIcon,
  OrganizationIcon,
  PencilIcon,
  PlusIcon,
} from "@primer/octicons-react";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import {
  ACCOUNTS_DESCRIPTION,
  emptyAccountForm,
  type AccountRowView,
  type AccountsViewModel,
  type AccountFormValues,
} from "@/features/accounts";
import { setAccountClosedAction } from "@/server/actions/accounts";
import { AccountFormDialog } from "./account-form-dialog";
import { CloseAccountDialog } from "./close-account-dialog";
import styles from "./accounts.module.css";

type OpenDialog =
  | { kind: "form"; initial: AccountFormValues }
  | { kind: "close"; account: AccountRowView }
  | null;

export function AccountsView({ groups, closed }: AccountsViewModel) {
  const [dialog, setDialog] = useState<OpenDialog>(null);
  const [reopenError, setReopenError] = useState<string | null>(null);
  const [reopeningId, setReopeningId] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const router = useRouter();

  const closeDialog = () => setDialog(null);

  /**
   * After a successful write, ask for the page again. The action already
   * revalidates /accounts, so this is a second, harmless request. The stale
   * screen it was added for came from a `loading.tsx` Suspense boundary
   * (Next 15.4.2–16.1; see src/app/__tests__/no-suspense-boundaries.test.ts).
   */
  const afterSave = () => {
    setDialog(null);
    router.refresh();
  };

  function reopen(accountId: string) {
    setReopenError(null);
    setReopeningId(accountId);
    startTransition(async () => {
      const result = await setAccountClosedAction(accountId, false);
      setReopeningId(null);
      if (result.ok) router.refresh();
      else setReopenError(result.error);
    });
  }

  const addButton = (
    <Button
      variant="primary"
      leadingVisual={PlusIcon}
      onClick={() => setDialog({ kind: "form", initial: emptyAccountForm() })}
    >
      Add account
    </Button>
  );

  return (
    <>
      <PageHeader
        title="Accounts"
        description={ACCOUNTS_DESCRIPTION}
        actions={addButton}
      />

      <div className={styles.stack}>
        {groups.length === 0 ? (
          <EmptyState
            icon={OrganizationIcon}
            variant="outlined"
            title="No accounts yet"
            description="Add the accounts your money lives in. Safe to Spend needs at least one checking or cash account with its current balance."
            action={addButton}
          />
        ) : (
          groups.map((group) => (
            <section
              key={group.group}
              aria-labelledby={`group-${group.group}-heading`}
            >
              <div className={styles.groupHead}>
                <div>
                  <h2
                    id={`group-${group.group}-heading`}
                    className={styles.groupHeading}
                  >
                    {group.label}
                  </h2>
                  <p className={styles.groupDescription}>{group.description}</p>
                </div>
                <span className={styles.groupTotal}>{group.totalLabel}</span>
              </div>
              <Card padding="none">
                <ul className={styles.rows}>
                  {group.accounts.map((account) => (
                    <li key={account.id} className={styles.row}>
                      <div className={styles.rowMain}>
                        <span className={styles.rowName}>{account.name}</span>
                        <div className={styles.rowMeta}>
                          <span>{account.roleLabel}</span>
                          <span>{account.typeLabel}</span>
                          {account.institution ? (
                            <span>{account.institution}</span>
                          ) : null}
                          {account.masked ? (
                            <span
                              aria-label={`ending in ${account.masked.slice(-4)}`}
                            >
                              {account.masked}
                            </span>
                          ) : null}
                        </div>
                      </div>
                      <span
                        className={`${styles.rowAmount} ${styles.rowBalance}`}
                      >
                        {account.balanceLabel}
                        <span className={styles.rowBalanceDate}>
                          {account.balanceDateLabel}
                        </span>
                      </span>
                      <div className={styles.rowActions}>
                        <IconButton
                          icon={PencilIcon}
                          variant="invisible"
                          aria-label={`Edit ${account.name}`}
                          onClick={() =>
                            setDialog({ kind: "form", initial: account.form })
                          }
                        />
                        <IconButton
                          icon={ArchiveIcon}
                          variant="invisible"
                          aria-label={`Close ${account.name}`}
                          onClick={() => setDialog({ kind: "close", account })}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              </Card>
            </section>
          ))
        )}

        {closed.length > 0 ? (
          <details className={styles.archived}>
            <summary>
              Closed accounts ({closed.length}) &mdash; kept in history
            </summary>
            <div className={styles.archivedList}>
              {reopenError ? (
                <Flash variant="danger" className={styles.pageError}>
                  {reopenError}
                </Flash>
              ) : null}
              <Card variant="subtle" padding="none">
                <ul className={styles.rows}>
                  {closed.map((account) => (
                    <li
                      key={account.id}
                      className={`${styles.row} ${styles.archivedRow}`}
                    >
                      <div className={styles.rowMain}>
                        <span className={styles.rowName}>{account.name}</span>
                        <div className={styles.rowMeta}>
                          <span>{account.typeLabel}</span>
                          <span>Closed {account.closedOn}</span>
                        </div>
                      </div>
                      <Button
                        size="small"
                        loading={reopeningId === account.id}
                        aria-label={`Reopen ${account.name}`}
                        onClick={() => reopen(account.id)}
                      >
                        Reopen
                      </Button>
                    </li>
                  ))}
                </ul>
              </Card>
            </div>
          </details>
        ) : null}
      </div>

      {dialog?.kind === "form" ? (
        <AccountFormDialog
          initial={dialog.initial}
          onClose={closeDialog}
          onSaved={afterSave}
        />
      ) : null}
      {dialog?.kind === "close" ? (
        <CloseAccountDialog
          account={dialog.account}
          onClose={closeDialog}
          onSaved={afterSave}
        />
      ) : null}
    </>
  );
}
