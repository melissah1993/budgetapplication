import { recordErrorReport } from "@/server/monitoring/record-error-report";

/**
 * Unhandled server errors (criterion 6.8). Headers and the error message
 * are not forwarded. A failure here must not replace the original error.
 */
export async function onRequestError(
  error: unknown,
  request: { path: string },
  context: { routePath: string },
): Promise<void> {
  try {
    const named =
      error !== null && typeof error === "object"
        ? (error as { name?: unknown; code?: unknown; digest?: unknown })
        : {};
    recordErrorReport({
      path: context.routePath || request.path,
      errorName: named.name,
      errorCode: named.code,
      digest: named.digest,
    });
  } catch {
    // The original request error still propagates.
  }
}
