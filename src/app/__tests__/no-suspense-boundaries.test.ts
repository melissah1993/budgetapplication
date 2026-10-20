import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * A guard against a Next.js bug this app hit: on a page inside a Suspense
 * boundary whose data arrives quickly, the update from a server action's
 * revalidation is sometimes dropped. The page keeps showing the old data
 * until something else re-renders it. A `loading.tsx` file is such a
 * boundary.
 *
 * Reported as vercel/next.js#87529: introduced in 15.4.2-canary.20 (a React
 * upgrade), still present in 15.5.28, gone by 16.2. Reproduced on 15.5.22 with
 * a production build: a page with `loading.tsx` lost 5 of
 * 87 saves; the same page without it lost none of 180. It was the stale
 * Accounts, Budgets, and Goals screens behind CI's flaky saves.
 *
 * Remove this guard only after upgrading past the fix and re-checking.
 */

const ROOT = path.resolve(process.cwd(), "src");

function files(dir: string): string[] {
  return readdirSync(dir, { recursive: true, encoding: "utf8" })
    .map((entry) => path.join(dir, entry))
    .filter((file) => /\.(tsx?|jsx?)$/.test(file))
    .filter((file) => !file.includes(`${path.sep}__tests__${path.sep}`));
}

describe("no Suspense boundaries around pages (Next.js stale-update bug)", () => {
  it("has no loading.tsx route files", () => {
    const loading = files(path.join(ROOT, "app")).filter((file) =>
      /^loading\.(tsx?|jsx?)$/.test(path.basename(file)),
    );
    expect(loading.map((file) => path.relative(ROOT, file))).toEqual([]);
  });

  it("uses no <Suspense> in pages or components", () => {
    const suspense = [
      ...files(path.join(ROOT, "app")),
      ...files(path.join(ROOT, "components")),
    ].filter((file) => /<Suspense[\s>]/.test(readFileSync(file, "utf8")));
    expect(suspense.map((file) => path.relative(ROOT, file))).toEqual([]);
  });
});
