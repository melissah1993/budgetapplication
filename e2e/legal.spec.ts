import { expect, test } from "@playwright/test";

/**
 * Criteria 6.7 and 6.15. The policy and terms are public, linked from
 * sign-up and the landing footer, and the policy states collection,
 * what is never collected, retention, and backup limits.
 */
test("publishes the privacy policy and terms", async ({ page }) => {
  await page.goto("/login?mode=signup");
  await page.getByRole("link", { name: "Privacy policy" }).click();
  await expect(page).toHaveURL(/\/privacy/);
  await expect(
    page.getByRole("heading", { name: "Privacy policy" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "What we collect" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "What we never collect" }),
  ).toBeVisible();
  await expect(page.getByText("Bank usernames, passwords")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "How long we keep it" }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "Backups" })).toBeVisible();
  await expect(
    page.getByText("cannot be removed from them one row at a time"),
  ).toBeVisible();

  await page.goto("/terms");
  await expect(page.getByRole("heading", { name: "Terms" })).toBeVisible();
  await expect(page.getByText("not guarantees")).toBeVisible();

  await page.goto("/");
  const footer = page.getByRole("contentinfo");
  await footer.getByRole("link", { name: "Privacy policy" }).click();
  await expect(page).toHaveURL(/\/privacy/);
  await page.goto("/");
  await footer.getByRole("link", { name: "Terms" }).click();
  await expect(page).toHaveURL(/\/terms/);
});
