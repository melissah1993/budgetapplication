import { afterEach, describe, expect, it, vi } from "vitest";
import {
  REDACTED,
  logError,
  logEvent,
  logWarning,
  redactFields,
} from "@/lib/logger";

// Every value below is synthetic.
const ID = "3f2b8c1e-9a4d-4e6f-8b2a-1c0d9e8f7a6b";

function captured(spy: ReturnType<typeof vi.spyOn>) {
  expect(spy).toHaveBeenCalledTimes(1);
  return JSON.parse(spy.mock.calls[0][0] as string) as Record<string, unknown>;
}

afterEach(() => vi.restoreAllMocks());

describe("redactFields", () => {
  it("keeps ids, counts, flags, and short codes", () => {
    expect(
      redactFields({
        importId: ID,
        rowCount: 312,
        duplicateCount: 0,
        consented: true,
        status: "committed",
        sqlstate: "23514",
        missing: undefined,
        cleared: null,
      }),
    ).toEqual({
      importId: ID,
      rowCount: 312,
      duplicateCount: 0,
      consented: true,
      status: "committed",
      sqlstate: "23514",
      missing: undefined,
      cleared: null,
    });
  });

  it.each([
    ["email", "person@example.test"],
    ["userEmail", "person"],
    ["accessToken", "abc123"],
    ["password", "hunter2"],
    ["description", "COFFEE"],
    ["rawDescription", "COFFEE"],
    ["merchant", "COFFEE"],
    ["accountNumber", "12345678"],
    ["masked_identifier", "1234"],
    ["displayName", "Pat"],
    ["fileName", "statement.csv"],
    ["amountCents", 450],
    ["balance", 100],
    ["paymentTotal", 10],
    ["csv", "a,b"],
  ])("redacts %s whatever its value", (key, value) => {
    expect(redactFields({ [key]: value })[key]).toBe(REDACTED);
  });

  it("redacts free text, fractions, and bigints under any key", () => {
    expect(
      redactFields({
        detail: "Everyday checking ending 1234",
        reason: "spent at store",
        ratio: 12.5,
        value: 4500n,
        weird: "a@b",
      }),
    ).toEqual({
      detail: REDACTED,
      reason: REDACTED,
      ratio: REDACTED,
      value: REDACTED,
      weird: REDACTED,
    });
  });
});

describe("logEvent and logWarning", () => {
  it("writes one JSON line with the event and redacted fields", () => {
    const spy = vi.spyOn(console, "info").mockImplementation(() => {});
    logEvent("import.committed", {
      importId: ID,
      rowCount: 3,
      description: "X",
    });
    expect(captured(spy)).toEqual({
      level: "info",
      event: "import.committed",
      importId: ID,
      rowCount: 3,
      description: REDACTED,
    });
  });

  it("replaces an event name that is not a plain token", () => {
    const spy = vi.spyOn(console, "warn").mockImplementation(() => {});
    logWarning("saved person@example.test");
    expect(captured(spy).event).toBe("invalid_event_name");
  });
});

describe("logError", () => {
  it("logs the error's name and code, never its message or stack", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const error = Object.assign(
      new Error('duplicate key value: (description)=("COFFEE 450")'),
      { code: "23505" },
    );
    logError("import.commit_failed", error, { importId: ID });

    const line = captured(spy);
    expect(line).toEqual({
      level: "error",
      event: "import.commit_failed",
      errorName: "Error",
      errorCode: "23505",
      importId: ID,
    });
    expect(JSON.stringify(line)).not.toContain("COFFEE");
  });

  it("copes with things that are not errors", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    logError("x.failed", "row 7: COFFEE 4.50");
    expect(captured(spy)).toEqual({
      level: "error",
      event: "x.failed",
      errorName: "unknown",
    });
  });
});
