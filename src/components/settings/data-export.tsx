"use client";

import { Button } from "@primer/react";
import { Card } from "@/components/ui/card";
import styles from "./data-export.module.css";

/** Download of every user-owned row. The file is built for this click. */
export function DataExport() {
  return (
    <Card as="section" padding="large" aria-labelledby="export-heading">
      <h2 id="export-heading" className={styles.heading}>
        Your data
      </h2>
      <p className={styles.description}>
        Download every row stored for this account, as JSON and as CSV. The file
        is created when you ask for it and is not kept on the server.
      </p>
      <div className={styles.actions}>
        <Button
          onClick={() => {
            window.location.assign("/settings/export");
          }}
        >
          Download my data
        </Button>
      </div>
    </Card>
  );
}
