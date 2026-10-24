import { readFileSync } from "node:fs";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { signUp } from "./helpers";

/**
 * Criterion 6.9. User B's session cannot see user A's account through the
 * app's routes, including the export. Database functions are covered by the
 * cross-tenant cases in `scripts/*.integration.sql`.
 */

const ACCOUNT = "Synthetic Checking";

const ROUTES = [
  "/dashboard",
  "/accounts",
  "/transactions",
  "/paychecks",
  "/bills",
  "/debts",
  "/budgets",
  "/goals",
  "/imports",
  "/settings",
];

async function addAccount(page: Page) {
  await page.goto("/accounts");
  await page
    .getByRole("button", { name: "Add account", exact: true })
    .first()
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(/^Name/).fill(ACCOUNT);
  await dialog.getByLabel(/Current balance|Amount owed/).fill("25");
  await dialog
    .getByRole("button", { name: "Add account", exact: true })
    .click();
  await expect(dialog).toBeHidden();
}

async function session(browser: Browser) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await signUp(page);
  return { context, page };
}

test("a second user cannot read the first user's data", async ({ browser }) => {
  const first = await session(browser);
  await addAccount(first.page);
  await expect(first.page.getByText(ACCOUNT, { exact: true })).toBeVisible();

  const second = await session(browser);
  const landing = await second.page.goto("/accounts");
  const csp = landing?.headers()["content-security-policy"] ?? "";
  expect(csp).toContain("frame-ancestors 'none'");
  expect(csp).not.toContain("unsafe-eval");
  expect(landing?.headers()["referrer-policy"]).toBe("no-referrer");
  expect(landing?.headers()["x-frame-options"]).toBe("DENY");

  for (const route of ROUTES) {
    await second.page.goto(route);
    await expect(second.page.getByText(ACCOUNT)).toHaveCount(0);
  }

  await second.page.goto("/settings");
  const downloadPromise = second.page.waitForEvent("download");
  await second.page.getByRole("button", { name: "Download my data" }).click();
  const download = await downloadPromise;
  const path = await download.path();
  expect(path).toBeTruthy();
  const text = readFileSync(path as string).toString("utf8");
  expect(text).not.toContain(ACCOUNT);

  await first.context.close();
  await second.context.close();
});
