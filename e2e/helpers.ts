import { expect, type Page } from "@playwright/test";

/** Synthetic credentials only; every test account is new and local. */
const PASSWORD = "synthetic-password-1";

function uniqueEmail(): string {
  return `e2e.${Date.now()}.${Math.floor(Math.random() * 1e6)}@example.test`;
}

/** Signs up a brand-new user and waits for first-run setup to open. */
export async function signUp(page: Page) {
  await page.goto("/login?mode=signup");
  await page.getByLabel(/Email/).fill(uniqueEmail());
  await page.getByLabel(/Password/).fill(PASSWORD);
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click();
  await expect(page).toHaveURL(/\/setup/);
}
