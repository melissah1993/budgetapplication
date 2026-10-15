"use client";

import { Button, Flash } from "@primer/react";
import { PageHeader } from "@/components/ui/page-header";

/**
 * Shown when accounts cannot be loaded. Deliberately generic: the underlying
 * error may mention financial data and is not rendered.
 */
export default function AccountsError({ reset }: { reset: () => void }) {
  return (
    <>
      <PageHeader title="Accounts" />
      <Flash variant="danger">
        <p style={{ margin: 0 }}>
          Your accounts could not be loaded. Nothing was changed.
        </p>
        <div style={{ marginTop: "var(--mc-space-3)" }}>
          <Button onClick={reset}>Try again</Button>
        </div>
      </Flash>
    </>
  );
}
