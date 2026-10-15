/**
 * The only way application code writes logs (rules.md Security #7, #17;
 * privacy-architecture.md G5).
 *
 * Redaction is the default, in every environment: a field is written only
 * when its value is plainly not financial or personal data — an id, a count,
 * a flag, or a short code. Everything else becomes "[REDACTED]". Errors are
 * logged by name and code only; their messages and stacks can carry values.
 *
 * `eslint.config.mjs` forbids `console` everywhere else in `src/`.
 */

export type LogValue = string | number | boolean | bigint | null | undefined;
export type LogFields = Record<string, LogValue>;

export const REDACTED = "[REDACTED]";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Event names, enum values, status and error codes. No spaces, no `@`. */
const TOKEN = /^[A-Za-z0-9_.:-]{1,64}$/;

/** Keys whose values are redacted whatever they look like. */
const SENSITIVE_KEY_PARTS = [
  "email",
  "token",
  "secret",
  "password",
  "passwd",
  "cookie",
  "session",
  "authorization",
  "apikey",
  "name",
  "description",
  "memo",
  "note",
  "merchant",
  "payee",
  "address",
  "phone",
  "routing",
  "iban",
  "card",
  "accountnumber",
  "identifier",
  "masked",
  "csv",
  "raw",
  "content",
  "file",
  "row",
  "amount",
  "cents",
  "balance",
  "price",
  "total",
  "income",
  "salary",
  "payment",
  "limit",
];

/** Keys that are counts by convention and safe as plain integers. */
const COUNT_KEY = /(count|total_rows|attempt)$/i;

function normalizeKey(key: string): string {
  return key.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function isSensitiveKey(key: string): boolean {
  const normalized = normalizeKey(key);
  if (COUNT_KEY.test(key)) return false;
  return SENSITIVE_KEY_PARTS.some((part) => normalized.includes(part));
}

/** The value as it may be logged, or REDACTED. */
export function redactValue(key: string, value: LogValue): LogValue {
  if (value === null || value === undefined) return value;
  if (isSensitiveKey(key)) return REDACTED;
  if (typeof value === "boolean") return value;
  // Counts only. A fraction is far more likely money than a count, and a
  // bigint is how this codebase carries cents.
  if (typeof value === "number") {
    return Number.isSafeInteger(value) ? value : REDACTED;
  }
  if (typeof value === "bigint") return REDACTED;
  return UUID.test(value) || TOKEN.test(value) ? value : REDACTED;
}

export function redactFields(fields: LogFields = {}): LogFields {
  return Object.fromEntries(
    Object.entries(fields).map(([key, value]) => [
      key,
      redactValue(key, value),
    ]),
  );
}

function eventName(event: string): string {
  return TOKEN.test(event) ? event : "invalid_event_name";
}

function write(level: "info" | "warn" | "error", line: LogFields): void {
  const text = JSON.stringify(line);
  if (level === "error") console.error(text);
  else if (level === "warn") console.warn(text);
  else console.info(text);
}

/** Records that something happened: `logEvent("import.committed", { importId, rowCount })`. */
export function logEvent(event: string, fields?: LogFields): void {
  write("info", {
    level: "info",
    event: eventName(event),
    ...redactFields(fields),
  });
}

export function logWarning(event: string, fields?: LogFields): void {
  write("warn", {
    level: "warn",
    event: eventName(event),
    ...redactFields(fields),
  });
}

/**
 * Records a failure by the error's name and code (for example a Postgres
 * SQLSTATE), never its message or stack, which can contain row values.
 */
export function logError(
  event: string,
  error: unknown,
  fields?: LogFields,
): void {
  const name =
    error instanceof Error && TOKEN.test(error.name) ? error.name : "unknown";
  const rawCode =
    typeof error === "object" && error !== null && "code" in error
      ? (error as { code: unknown }).code
      : undefined;
  const code =
    typeof rawCode === "string" && TOKEN.test(rawCode) ? rawCode : undefined;
  write("error", {
    level: "error",
    event: eventName(event),
    errorName: name,
    errorCode: code,
    ...redactFields(fields),
  });
}
