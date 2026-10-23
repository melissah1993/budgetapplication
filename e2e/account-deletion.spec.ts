import { expect, test } from "@playwright/test";
import { TEST_PASSWORD, signUp } from "./helpers";

/**
 * Criteria 6.6 and 6.14. The password confirms the deletion. A wrong
 * password leaves the session in place. Synthetic credentials only.
 */
test("deletes the account after the password matches", async ({ page }) => {
  const email = await signUp(page);
  await page.goto("/settings");

  await page
    .getByRole("button", { name: "Delete account", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Password").fill("wrong-password");
  await dialog.getByRole("button", { name: "Delete my account" }).click();
  await expect(dialog.getByText("That password does not match.")).toBeVisible();
  await expect(page).toHaveURL(/\/settings/);

  await dialog.getByLabel("Password").fill(TEST_PASSWORD);
  await dialog.getByRole("button", { name: "Delete my account" }).click();
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByText("Your account has been deleted.")).toBeVisible();

  await page.getByLabel(/Email/).fill(email);
  await page.getByLabel(/Password/).fill(TEST_PASSWORD);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/login/);
  await expect(page).not.toHaveURL(/\/dashboard/);
});
