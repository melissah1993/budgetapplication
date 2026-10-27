/**
 * An unhandled-error report (criteria 6.8 and 6.13). The result is an
 * allowlist: a route label, an error name, and sometimes a digest. Messages,
 * stacks, amounts, descriptions, balances, and account identifiers are not
 * fields on this object, so they cannot be sent on.
 */

/**
 * Every page and route handler under `src/app`, as a label: the path's
 * segments joined with dots, route groups left out. Any other path is
 * reported as "other", so a report cannot carry text the app did not
 * write. `scrub-error-report.test.ts` checks this list against `src/app`.
 */
export const ROUTE_LABELS = [
  "root",
  "accounts",
  "api.error-report",
  "auth.callback",
  "bills",
  "budgets",
  "dashboard",
  "debts",
  "goals",
  "imports",
  "login",
  "login.update-password",
  "paychecks",
  "privacy",
  "settings",
  "settings.export",
  "setup",
  "terms",
  "transactions",
] as const;
const ROUTES = new Set<string>(ROUTE_LABELS);
const ERROR_NAMES = new Set([
  "Error",
  "TypeError",
  "ReferenceError",
  "SyntaxError",
  "RangeError",
  "AggregateError",
]);
const CODE = /^[A-Za-z][A-Za-z0-9_.:-]{0,31}$/;
const DIGEST = /^[A-Za-z0-9_-]{1,64}$/;

export interface ErrorReport {
  route: string;
  errorName: string;
  errorCode?: string;
  digest?: string;
}

function routeLabel(path: string): string {
  const pathname = path.split("?")[0]?.split("#")[0] ?? "";
  if (!pathname.startsWith("/")) return "unknown";
  const label =
    pathname
      .split("/")
      .filter((segment) => segment.length > 0)
      .join(".") || "root";
  return ROUTES.has(label) ? label : "other";
}

function errorName(value: unknown): string {
  return typeof value === "string" && ERROR_NAMES.has(value)
    ? value
    : "unknown";
}

function errorCode(value: unknown): string | undefined {
  return typeof value === "string" && CODE.test(value) ? value : undefined;
}

function digest(value: unknown): string | undefined {
  return typeof value === "string" && DIGEST.test(value) ? value : undefined;
}

/** Keeps only the allowlisted fields. Every other property is ignored. */
export function scrubErrorReport(input: unknown): ErrorReport {
  const source =
    input !== null && typeof input === "object"
      ? (input as Record<string, unknown>)
      : {};
  const path = typeof source.path === "string" ? source.path : "";
  const code = errorCode(source.errorCode);
  const digestValue = digest(source.digest);
  return {
    route: routeLabel(path),
    errorName: errorName(source.errorName),
    ...(code ? { errorCode: code } : {}),
    ...(digestValue ? { digest: digestValue } : {}),
  };
}
