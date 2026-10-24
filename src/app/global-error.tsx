"use client";

import { useReportError } from "@/lib/monitoring/use-report-error";

/**
 * Last-resort page. The error message is not shown: it can contain data
 * from the page that failed.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useReportError(error);

  return (
    <html lang="en">
      <body>
        <h1>Something went wrong</h1>
        <p>Nothing was changed.</p>
        <button type="button" onClick={() => reset()}>
          Try again
        </button>
      </body>
    </html>
  );
}
