import { test, expect } from "@playwright/test";
import { signUp } from "./helpers";

/**
 * The cash buffer on Settings. The dashboard still withholds Safe to Spend,
 * so this checks that the amount is saved and shown again, not that the
 * dashboard number moved.
 */
test("saves a cash buffer and shows it again", async ({ page }) => {
  await signUp(page);
  await page.goto("/settings");

  const amount = page.getByLabel("Amount to keep");
  await expect(amount).toHaveValue("0.00");
  await amount.fill("250");
  await page.getByRole("button", { name: "Save cash buffer" }).click();
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();

  await page.reload();
  await expect(page.getByLabel("Amount to keep")).toHaveValue("250.00");
});
