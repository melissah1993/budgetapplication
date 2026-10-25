import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

function findDbContainer(): string | null {
  const listing = spawnSync("docker", ["ps", "--format", "{{.Names}}"], {
    encoding: "utf8",
  });
  if (listing.status !== 0) {
    return null;
  }
  return (
    listing.stdout
      .split(/\r?\n/)
      .map((name) => name.trim())
      .find((name) => name.includes("supabase_db")) ?? null
  );
}

const container = findDbContainer();
const requireDb = process.env.REQUIRE_SCHEMA_DB === "1";

if (requireDb && !container) {
  throw new Error(
    "REQUIRE_SCHEMA_DB=1 but no supabase_db container is running. Start local Supabase first.",
  );
}

const SCRIPTS = [
  ["F9, F10, F12, and F19", "scripts/schema-hardening.integration.sql"],
  ["F4, F5, and F16", "scripts/setup-plan.integration.sql"],
  ["accounts", "scripts/accounts.integration.sql"],
  ["imports (ONB-1)", "scripts/imports.integration.sql"],
  ["onboarding (ONB-9)", "scripts/onboarding.integration.sql"],
  ["transaction corrections (2.10)", "scripts/transactions.integration.sql"],
  ["manual transactions", "scripts/manual-transactions.integration.sql"],
  ["pay schedules (US-070)", "scripts/paychecks.integration.sql"],
  ["recurring bills (3.4–3.8)", "scripts/bills.integration.sql"],
  ["promotional balances (5.7)", "scripts/promotions.integration.sql"],
  ["account deletion (6.6, 6.14)", "scripts/account-deletion.integration.sql"],
  ["tenant foreign keys (6.17)", "scripts/tenant-fk-allowlist.integration.sql"],
  ["rate limits", "scripts/rate-limit.integration.sql"],
] as const;

describe.skipIf(!container)("schema hardening", () => {
  it.each(SCRIPTS)("applies %s against the live database", (_label, script) => {
    const sqlPath = path.resolve(process.cwd(), script);
    const sql = readFileSync(sqlPath, "utf8");
    const result = spawnSync(
      "docker",
      [
        "exec",
        "-i",
        container as string,
        "psql",
        "-U",
        "postgres",
        "-d",
        "postgres",
        "-v",
        "ON_ERROR_STOP=1",
      ],
      { encoding: "utf8", input: sql },
    );

    expect(result.status, result.stderr || result.stdout).toBe(0);
  });
});
