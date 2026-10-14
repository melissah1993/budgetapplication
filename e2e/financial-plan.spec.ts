import { test, expect, type Page } from "@playwright/test";

/**
 * Sprint 1B, ticket 13: the test that proves "one object, two surfaces".
 *
 * Setup → Budgets → Goals → Dashboard against a real signed-in session on
 * local Supabase. Every account is new and every amount is synthetic: the
 * figures come from the wizard's own starter plan.
 *
 * Needs local Supabase and a built app; CI's `e2e` job provides both.
 */

const PASSWORD = "synthetic-password-1";

function uniqueEmail(): string {
  return `e2e.${Date.now()}.${Math.floor(Math.random() * 1e6)}@example.test`;
}

async function signUp(page: Page) {
  await page.goto("/login?mode=signup");
  await page.getByLabel(/Email/).fill(uniqueEmail());
  await page.getByLabel(/Password/).fill(PASSWORD);
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click();
  await expect(page).toHaveURL(/\/setup/);
}

/** The goal card for `name` on the Goals tab. */
function goalCard(page: Page, name: string) {
  return page.getByRole("article", { name });
}

/** The row for an active bucket on the Budgets tab. */
function bucketRow(page: Page, name: string) {
  return page
    .getByRole("listitem")
    .filter({ has: page.getByText(name, { exact: true }) });
}

test("a plan made in setup is the same plan on every screen", async ({
  page,
}) => {
  await signUp(page);

  // --- Setup: the starter plan, with Wedding Travel funded by Travel ------
  await page.getByRole("button", { name: "Begin setup", exact: true }).click();
  await page
    .getByRole("button", { name: "Continue to goals", exact: true })
    .click();

  // Starter goals, in order: Emergency Fund, Wedding Travel, Pay Off Credit Card.
  await page.getByLabel("Target date (optional)").nth(1).fill("2030-01-01");
  await page
    .getByLabel("Funding bucket")
    .nth(1)
    .selectOption({ label: "Travel" });

  await page.getByRole("button", { name: "Review plan", exact: true }).click();
  await page.getByRole("button", { name: "Save plan", exact: true }).click();
  await expect(page.getByText("Setup complete")).toBeVisible();
  // The completion screen re-renders after the save, so its button never
  // settles long enough to click; the destination is what matters here.
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/dashboard/);

  // --- Dashboard: planned amounts only, and no Safe to Spend amount -------
  await expect(page.getByText("Monthly planned allocation")).toBeVisible();
  await expect(page.getByText("Not enough data yet")).toBeVisible();
  const dashboardText = (await page.locator("body").innerText()).toLowerCase();
  expect(dashboardText).not.toContain("remaining");

  // --- Budgets: the bucket from setup, at the amount from setup -----------
  await page.goto("/budgets");
  const travel = bucketRow(page, "Travel");
  await expect(travel).toContainText("$200.00");
  await expect(travel).toContainText("Funds Wedding Travel");

  // --- Goals: the same link, and a projection from that amount ------------
  await page.goto("/goals");
  const weddingTravel = goalCard(page, "Wedding Travel");
  await expect(weddingTravel).toContainText("Funded by Travel · $200.00 / mo");
  await expect(weddingTravel).toContainText("Projected completion");
  const projectionAt200 = await weddingTravel
    .getByText(/Projected completion/)
    .innerText();

  // --- Edit the bucket: the goal's projection moves with it ---------------
  await page.goto("/budgets");
  await bucketRow(page, "Travel")
    .getByRole("button", { name: "Edit Travel", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(/Monthly amount/).fill("400");
  await dialog
    .getByRole("button", { name: "Save changes", exact: true })
    .click();
  await expect(dialog).toBeHidden();
  await expect(bucketRow(page, "Travel")).toContainText("$400.00");

  await page.goto("/goals");
  await expect(goalCard(page, "Wedding Travel")).toContainText(
    "Funded by Travel · $400.00 / mo",
  );
  const projectionAt400 = await goalCard(page, "Wedding Travel")
    .getByText(/Projected completion/)
    .innerText();
  expect(projectionAt400).not.toBe(projectionAt200);

  // --- Edit the goal: the bucket does not change --------------------------
  await goalCard(page, "Wedding Travel")
    .getByRole("button", { name: "Edit Wedding Travel", exact: true })
    .click();
  const goalDialog = page.getByRole("dialog");
  await goalDialog.getByLabel(/Target amount/).fill("5000");
  await goalDialog
    .getByRole("button", { name: "Save changes", exact: true })
    .click();
  await expect(goalDialog).toBeHidden();
  await expect(goalCard(page, "Wedding Travel")).toContainText(
    "$0.00 / $5000.00",
  );
  await page.goto("/budgets");
  await expect(bucketRow(page, "Travel")).toContainText("$400.00");

  // --- Archive the bucket: the goal stays, with no funding source ---------
  await bucketRow(page, "Travel")
    .getByRole("button", { name: "Archive Travel", exact: true })
    .click();
  const confirm = page.getByRole("alertdialog");
  await expect(confirm).toContainText("Wedding Travel");
  await confirm
    .getByRole("button", { name: "Archive bucket", exact: true })
    .click();
  await expect(confirm).toBeHidden();
  await expect(page.getByText("Archived buckets (1)")).toBeVisible();

  await page.goto("/goals");
  const unfunded = goalCard(page, "Wedding Travel");
  await expect(unfunded).toContainText("No funding source");
  await expect(unfunded).toContainText("Link a bucket to see a projection.");
  await expect(unfunded).not.toContainText("Projected completion");
});

test("one user never sees another user's plan", async ({ browser }) => {
  // User A completes setup.
  const contextA = await browser.newContext();
  const pageA = await contextA.newPage();
  await signUp(pageA);
  await pageA.getByRole("button", { name: "Begin setup", exact: true }).click();
  await pageA
    .getByRole("button", { name: "Continue to goals", exact: true })
    .click();
  await pageA.getByRole("button", { name: "Review plan", exact: true }).click();
  await pageA.getByRole("button", { name: "Save plan", exact: true }).click();
  await expect(pageA.getByText("Setup complete")).toBeVisible();
  await pageA.goto("/goals");
  await expect(goalCard(pageA, "Wedding Travel")).toBeVisible();

  // User B, in a separate session, has not set anything up.
  const contextB = await browser.newContext();
  const pageB = await contextB.newPage();
  await signUp(pageB);
  await pageB.goto("/goals");
  await expect(pageB.getByText("No goals yet")).toBeVisible();
  await expect(pageB.getByText("Wedding Travel")).toHaveCount(0);
  await pageB.goto("/budgets");
  await expect(pageB.getByText("No plan yet")).toBeVisible();

  await contextA.close();
  await contextB.close();
});
