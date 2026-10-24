/**
 * An unhandled-error report (criteria 6.8 and 6.13). The result is an
 * allowlist: a route label, an error name, and sometimes a digest. Messages,
 * stacks, amounts, descriptions, balances, and account identifiers are not
 * fields on this object, so they cannot be sent on.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ERROR_NAMES = new Set([
  "Error",
  "TypeError",
  "ReferenceError",
  "SyntaxError",
  "RangeError",
  "AggregateError",
]);
const SEGMENT = /^[A-Za-z0-9_[\]-]{1,64}$/;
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
  const segments = pathname
    .split("/")
    .filter((segment) => segment.length > 0)
    .map((segment) => {
      if (UUID.test(segment)) return segment;
      if (SEGMENT.test(segment) && !/\d/.test(segment)) return segment;
      return "_";
    });
  const label = segments.join(".").slice(0, 64);
  return label.length > 0 ? label : "root";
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
