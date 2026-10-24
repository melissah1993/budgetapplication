import { logError } from "@/lib/logger";
import {
  scrubErrorReport,
  type ErrorReport,
} from "@/lib/monitoring/scrub-error-report";

/**
 * The monitoring record. `logError` redacts again, and the scrubber has
 * already dropped everything except the allowlist (criteria 6.8 and 6.13).
 */
export function recordErrorReport(raw: unknown): ErrorReport {
  const report = scrubErrorReport(raw);
  const error = new Error("unhandled");
  error.name = report.errorName;
  logError("error.unhandled", error, {
    route: report.route,
    ...(report.errorCode ? { errorCode: report.errorCode } : {}),
    ...(report.digest ? { digest: report.digest } : {}),
  });
  return report;
}
