import { expect, type Page } from "@playwright/test";

/** Synthetic credentials only; every test account is new and local. */
const PASSWORD = "synthetic-password-1";

function uniqueEmail(): string {
  return `e2e.${Date.now()}.${Math.floor(Math.random() * 1e6)}@example.test`;
}

/** TEMPORARY flake diagnosis: browser console and errors, per page. */
export const browserLogs = new WeakMap<Page, string[]>();

/** Signs up a brand-new user and waits for first-run setup to open. */
export async function signUp(page: Page) {
  const logs: string[] = [];
  browserLogs.set(page, logs);
  page.on("console", (m) => logs.push(`console.${m.type()}: ${m.text()}`));
  page.on("pageerror", (e) => logs.push(`pageerror: ${e.message}`));
  await page.goto("/login?mode=signup");
  await page.getByLabel(/Email/).fill(uniqueEmail());
  await page.getByLabel(/Password/).fill(PASSWORD);
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click();
  await expect(page).toHaveURL(/\/setup/);
}

/**
 * From the setup welcome screen to the manual Buckets step. With statement
 * onboarding switched on (CI builds with it), "Begin setup" first offers a
 * choice of path; the manual path must stay exactly as it was.
 */
export async function beginManualSetup(page: Page) {
  await page.getByRole("button", { name: "Begin setup", exact: true }).click();
  const manual = page.getByRole("button", {
    name: "Set it up myself",
    exact: true,
  });
  const buckets = page.getByRole("button", {
    name: "Continue to goals",
    exact: true,
  });
  await expect(manual.or(buckets)).toBeVisible();
  if (await manual.isVisible()) await manual.click();
  await expect(buckets).toBeVisible();
}

/**
 * TEMPORARY flake diagnosis: records every response for `path` (the save's
 * own response and any refresh) and, when `check` fails, reports whether
 * each response already held `marker` and whether a reload shows it.
 */
export async function diagnoseStaleSave(
  page: Page,
  path: string,
  marker: { body: string; text: string },
  check: () => Promise<void>,
  start: () => Promise<void>,
) {
  const seen: Array<{ kind: string; at: number; has: Promise<boolean> }> = [];
  const t0 = Date.now();
  const listener = (response: import("@playwright/test").Response) => {
    const url = new URL(response.url());
    if (url.pathname !== path) return;
    const request = response.request();
    const kind = request.headers()["next-action"]
      ? "action"
      : request.headers()["rsc"]
        ? "rsc"
        : "document";
    seen.push({
      kind,
      at: Date.now() - t0,
      has: response
        .text()
        .then((body) => body.includes(marker.body))
        .catch(() => false),
    });
  };
  page.on("response", listener);
  await start();
  try {
    await check();
  } catch (error) {
    const rows = await Promise.all(
      seen.map(async (s) => `${s.kind}@${s.at}ms has=${await s.has}`),
    );
    // Does the page catch up on its own, and when? React holds a commit
    // for stylesheets for up to 60 s.
    const waited = Date.now();
    let caughtUpAfter = -1;
    try {
      await expect(page.getByText(marker.text).first()).toBeVisible({
        timeout: 15_000,
      });
      caughtUpAfter = Date.now() - waited;
    } catch {
      // still stale after 70 s
    }
    // Does the router still work? A soft navigation to the same page.
    const label = path === "/budgets" ? "Budgets" : "Accounts";
    let softNav = "not-tried";
    try {
      await page
        .getByRole("navigation", { name: "Primary" })
        .getByRole("link", { name: label, exact: true })
        .click();
      await expect(page.getByText(marker.text).first()).toBeVisible({
        timeout: 10_000,
      });
      softNav = "updated";
    } catch {
      softNav = "still-stale";
    }
    const sheets = await page.evaluate(() =>
      Array.from(document.querySelectorAll('link[rel="stylesheet"]')).map(
        (l) => {
          const link = l as HTMLLinkElement;
          let rules = -1;
          try {
            rules = link.sheet ? link.sheet.cssRules.length : -2;
          } catch {
            rules = -3;
          }
          return `${link.getAttribute("href")?.split("/").pop()}:${link.getAttribute("data-precedence") ?? "-"}:${rules}`;
        },
      ),
    );
    await page.reload();
    const afterReload = await page.getByText(marker.text).count();
    console.log(
      `STALE-SAVE ${path} marker=${JSON.stringify(marker)} responses=[${rows.join(", ")}] caughtUpAfterMs=${caughtUpAfter} softNav=${softNav} afterReload=${afterReload} sheets=${sheets.join(" ")}`,
    );
    throw error;
  } finally {
    page.off("response", listener);
  }
}
