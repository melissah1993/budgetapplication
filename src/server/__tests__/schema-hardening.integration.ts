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

describe.skipIf(!container)("schema hardening", () => {
  it("applies F9, F10, F12, and F19 against the live database", () => {
    const sqlPath = path.resolve(
      process.cwd(),
      "scripts/schema-hardening.integration.sql",
    );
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
