import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Criterion 6.10, source half. The build inspection is
 * `scripts/check-client-bundles.mjs`, which CI runs after `pnpm build`.
 */

function filesUnder(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    if (statSync(path).isDirectory()) return filesUnder(path);
    return path.endsWith(".ts") || path.endsWith(".tsx") ? [path] : [];
  });
}

describe("service-role key", () => {
  it("is not referenced anywhere the app compiles", () => {
    const needle = "SERVICE" + "_ROLE";
    const hits = filesUnder("src").filter((path) => {
      if (path.endsWith("no-service-role-client.test.ts")) return false;
      return readFileSync(path, "utf8").includes(needle);
    });
    expect(hits).toEqual([]);
  });
});
