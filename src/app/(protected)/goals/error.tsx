"use client";

import { Button, Flash } from "@primer/react";
import { PageHeader } from "@/components/ui/page-header";

/**
 * Shown when goals cannot be loaded. Deliberately generic: the underlying
 * error may mention financial data and is not rendered.
 */
export default function GoalsError({ reset }: { reset: () => void }) {
  return (
    <>
      <PageHeader title="Goals" />
      <Flash variant="danger">
        <p style={{ margin: 0 }}>
          Your goals could not be loaded. Nothing was changed.
        </p>
        <div style={{ marginTop: "var(--mc-space-3)" }}>
          <Button onClick={reset}>Try again</Button>
        </div>
      </Flash>
    </>
  );
}
