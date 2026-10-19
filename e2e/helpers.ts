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
