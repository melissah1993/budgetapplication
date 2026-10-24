import { readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ROUTE_LABELS,
  scrubErrorReport,
} from "@/lib/monitoring/scrub-error-report";
import { recordErrorReport } from "@/server/monitoring/record-error-report";

const PAGE = [
  "Everyday checking",
  "1234",
  "balance $2,500.00",
  "COFFEE SHOP",
  "-4.50",
  "weekly groceries",
].join(" ");

afterEach(() => vi.restoreAllMocks());

describe("scrubErrorReport", () => {
  it("drops a page full of transactions", () => {
    const report = scrubErrorReport({
      path: `/transactions?q=${encodeURIComponent(PAGE)}&balance=2500`,
      errorName: "COFFEE SHOP",
      errorCode: "250000",
      digest: PAGE,
      message: PAGE,
      stack: PAGE,
      description: "weekly groceries",
      amountCents: 450,
      balance: 250000,
      account: "1234",
      transactions: [{ description: "COFFEE SHOP", amount: "-4.50" }],
    });
    const encoded = JSON.stringify(report);
    expect(encoded).not.toContain("Everyday");
    expect(encoded).not.toContain("1234");
    expect(encoded).not.toContain("2,500");
    expect(encoded).not.toContain("2500");
    expect(encoded).not.toContain("COFFEE");
    expect(encoded).not.toContain("4.50");
    expect(encoded).not.toContain("groceries");
    expect(encoded).not.toContain("$");
    expect(report).toEqual({ route: "transactions", errorName: "unknown" });
  });

  it("keeps a route, an error name, a lettered code, and a digest", () => {
    expect(
      scrubErrorReport({
        path: "/settings/export?last4=1234",
        errorName: "TypeError",
        errorCode: "P0002",
        digest: "abcDEF_12",
      }),
    ).toEqual({
      route: "settings.export",
      errorName: "TypeError",
      errorCode: "P0002",
      digest: "abcDEF_12",
    });
    expect(scrubErrorReport({ path: "/" }).route).toBe("root");
  });

  it("reports a path the app does not serve as other", () => {
    for (const path of [
      "/groceries/weekly",
      "/accounts/1234",
      "/accounts/3f2b8c1e-9a4d-4e6f-8b2a-1c0d9e8f7a6b",
    ]) {
      expect(scrubErrorReport({ path }).route).toBe("other");
    }
  });

  it("lists every page and route handler under src/app", () => {
    const labels = new Set<string>();
    const walk = (directory: string) => {
      for (const name of readdirSync(directory)) {
        const path = join(directory, name);
        if (statSync(path).isDirectory()) {
          if (name !== "__tests__") walk(path);
        } else if (/^(page|route)\.tsx?$/.test(name)) {
          const label = relative(join("src", "app"), directory)
            .split(sep)
            .filter((segment) => segment && !segment.startsWith("("))
            .join(".");
          labels.add(label || "root");
        }
      }
    };
    walk(join("src", "app"));
    expect([...labels].sort()).toEqual([...ROUTE_LABELS].sort());
  });
});

describe("recordErrorReport", () => {
  it("logs the scrubbed report and not the page", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    recordErrorReport({
      path: "/transactions",
      errorName: "Error",
      message: PAGE,
    });
    expect(spy).toHaveBeenCalledTimes(1);
    const line = String(spy.mock.calls[0]?.[0]);
    expect(line).toContain("error.unhandled");
    expect(line).toContain("transactions");
    expect(line).not.toContain("COFFEE");
    expect(line).not.toContain("1234");
    expect(line).not.toContain("groceries");
  });
});
