import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { signUp } from "./helpers";

/**
 * Criterion 6.5. A signed-in user downloads every stored row. The account
 * name starts with "=" so the CSV prefix is in the file. Synthetic only.
 */

async function addAccount(page: Page, name: string) {
  await page
    .getByRole("button", { name: "Add account", exact: true })
    .first()
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(/^Name/).fill(name);
  await dialog.getByLabel(/Current balance|Amount owed/).fill("10");
  await dialog
    .getByRole("button", { name: "Add account", exact: true })
    .click();
  await expect(dialog).toBeHidden();
}

test("downloads a zip of JSON and CSV without storing it", async ({ page }) => {
  await signUp(page);
  await page.goto("/accounts");
  await addAccount(page, "=Rent");

  await page.goto("/settings");
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download my data" }).click();
  const download = await downloadPromise;

  expect(download.suggestedFilename()).toBe("mission-control-export.zip");
  const path = await download.path();
  expect(path).toBeTruthy();
  const text = readFileSync(path as string).toString("utf8");
  expect(text).toContain('"format": "mission-control-export"');
  expect(text).toContain('"financial_accounts"');
  expect(text).toContain('"name": "=Rent"');
  expect(text).toContain("'=Rent");
  expect(text).toContain("csv/profiles.csv");
});
