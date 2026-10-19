"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Flash, Link } from "@primer/react";
import { FileIcon, TrashIcon, UploadIcon } from "@primer/octicons-react";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  importSavedMessage,
  type ImportListItem,
} from "@/features/imports/import-list";
import type { OnboardingAccount } from "@/features/onboarding";
import type { CategorizationRule } from "@/types/finance";
import { DeleteImportDialog } from "./delete-import-dialog";
import { ImportStatementsFlow } from "./import-statements-flow";
import styles from "./imports.module.css";

interface ImportsViewProps {
  items: ImportListItem[];
  accounts: OnboardingAccount[];
  rules: CategorizationRule[];
}

/**
 * The Imports page (ONB-14): what was imported, per account and period, and
 * a way to delete an import or bring in more statements.
 */
export function ImportsView({ items, accounts, rules }: ImportsViewProps) {
  const router = useRouter();
  const [importing, setImporting] = useState(false);
  const [deleting, setDeleting] = useState<ImportListItem | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  if (importing) {
    return (
      <ImportStatementsFlow
        accounts={accounts}
        rules={rules}
        onCancel={() => setImporting(false)}
        onSaved={(inserted, skipped) => {
          setImporting(false);
          setNotice(importSavedMessage(inserted, skipped));
          router.refresh();
        }}
      />
    );
  }

  const importButton = (
    <Button
      variant="primary"
      leadingVisual={UploadIcon}
      disabled={accounts.length === 0}
      onClick={() => {
        setNotice(null);
        setImporting(true);
      }}
    >
      Import statements
    </Button>
  );

  return (
    <>
      <PageHeader
        title="Imports"
        description="Statements you've imported. Files are read on your device and never kept; each import keeps only its transactions."
        actions={importButton}
      />

      {notice ? (
        <Flash variant="success" className={styles.flash}>
          {notice}
        </Flash>
      ) : null}
      {accounts.length === 0 ? (
        <Flash className={styles.flash}>
          Add an account first: each statement belongs to one.{" "}
          <Link href="/accounts">Go to Accounts</Link>
        </Flash>
      ) : null}

      {items.length === 0 ? (
        <EmptyState
          variant="outlined"
          icon={FileIcon}
          title="No imports yet"
          description="Import a CSV statement to bring its transactions in."
        />
      ) : (
        <ul className={styles.list} aria-label="Imports">
          {items.map((item) => (
            <Card
              as="li"
              key={item.id}
              aria-label={item.label}
              className={styles.item}
            >
              <div className={styles.itemHead}>
                <div className={styles.itemWhat}>
                  <span className={styles.itemLabel}>{item.label}</span>
                  <span className={styles.meta}>
                    Saved {item.savedOn} · {item.rowCountLabel}
                  </span>
                </div>
                <StatusBadge status="neutral" icon={FileIcon}>
                  {item.purposeLabel}
                </StatusBadge>
              </div>
              {item.accounts.length > 0 ? (
                <ul className={styles.coverage}>
                  {item.accounts.map((account) => (
                    <li key={account.key}>
                      <span>{account.name}</span>
                      <span className={styles.meta}>{account.period}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
              <div className={styles.itemActions}>
                <Button
                  size="small"
                  variant="danger"
                  leadingVisual={TrashIcon}
                  aria-label={`Delete ${item.label}`}
                  onClick={() => setDeleting(item)}
                >
                  Delete import
                </Button>
              </div>
            </Card>
          ))}
        </ul>
      )}

      {deleting ? (
        <DeleteImportDialog
          item={deleting}
          onClose={() => setDeleting(null)}
          onDeleted={(deleted) => {
            setDeleting(null);
            setNotice(
              `Deleted the import and its ${deleted.toLocaleString("en-US")} ${deleted === 1 ? "transaction" : "transactions"}.`,
            );
            router.refresh();
          }}
        />
      ) : null}
    </>
  );
}
