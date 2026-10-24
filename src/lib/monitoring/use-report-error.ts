"use client";

import { useEffect } from "react";
import { scrubErrorReport } from "@/lib/monitoring/scrub-error-report";

/**
 * Sends a scrubbed report for a render error. The message and stack stay
 * in the browser.
 */
export function useReportError(error: { name?: string; digest?: string }) {
  useEffect(() => {
    // The server scrubs again. Only the path, the name, and the digest leave
    // the browser; a query string is not part of `pathname`.
    const body = scrubErrorReport({
      path: window.location.pathname,
      errorName: error.name,
      digest: error.digest,
    });
    void fetch("/api/error-report", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        path: window.location.pathname,
        errorName: body.errorName,
        digest: body.digest,
      }),
      keepalive: true,
    }).catch(() => undefined);
  }, [error]);
}
