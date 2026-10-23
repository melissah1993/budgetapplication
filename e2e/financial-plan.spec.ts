import { test, expect, type Page } from "@playwright/test";
import { beginManualSetup, signUp } from "./helpers";

/**
 * Sprint 1B, ticket 13: the test that proves "one object, two surfaces".
 *
 * Setup → Budgets → Goals → Dashboard against a real signed-in session on
 * local Supabase. Every account is new and every amount is synthetic: the
 * figures come from the wizard's own starter plan.
 *
 * Needs local Supabase and a built app; CI's `e2e` job provides both.
 */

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

/** A bucket's row in the dashboard's planned-allocation card. */
function dashboardBucketRow(page: Page, name: string) {
  return page
    .getByRole("region", { name: "Monthly planned allocation" })
    .getByRole("listitem")
    .filter({ hasText: new RegExp(`^${name} \\(`) });
}

/** A goal's entry in the dashboard's active-goals card. */
function dashboardGoal(page: Page, name: string) {
  return page
    .getByRole("region", { name: "Active goals" })
    .getByRole("listitem")
    .filter({ hasText: name });
}

/** The date in a Goals-tab "Projected completion <date>." line. */
function projectedDate(line: string): string {
  const match = /Projected completion (.+?)(?:\.| —)/.exec(line);
  if (!match) throw new Error(`No projected date in "${line}"`);
  return match[1];
}

/** The amount and month count in a "To reach the target date" line. */
function requiredMonthly(line: string): { dollars: number; months: string } {
  const pattern = /target date: \$(\d+\.\d{2}) \/ mo for (\d+ months?)/;
  const match = pattern.exec(line);
  if (!match) throw new Error(`No required monthly amount in "${line}"`);
  return { dollars: Number(match[1]), months: match[2] };
}

/**
 * Completes setup with the wizard's starter plan, Wedding Travel funded by
 * Travel ($200.00 / mo) with a far-off target date, and opens the dashboard.
 */
async function completeStarterSetup(page: Page) {
  await beginManualSetup(page);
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
}

test("a plan made in setup is the same plan on every screen", async ({
  page,
}) => {
  await signUp(page);

  // --- Setup: the starter plan, with Wedding Travel funded by Travel ------
  await completeStarterSetup(page);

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

  // --- Dashboard: the same new amount and the same projection -------------
  await page.goto("/dashboard");
  await expect(dashboardBucketRow(page, "Travel")).toContainText(
    "$400.00 planned",
  );
  const dashboardWedding = dashboardGoal(page, "Wedding Travel");
  await expect(dashboardWedding).toContainText("Funded by Travel");
  await expect(dashboardWedding).toContainText(
    `Projected ${projectedDate(projectionAt400)}`,
  );

  await page.goto("/goals");
  const requiredAt2000 = requiredMonthly(
    await goalCard(page, "Wedding Travel")
      .getByText(/To reach the target date/)
      .innerText(),
  );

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
    "$0.00 / $5,000.00",
  );
  // A larger target over the same months needs more each month; the bucket
  // still gives what it gave.
  const requiredLineAt5000 = goalCard(page, "Wedding Travel").getByText(
    /To reach the target date/,
  );
  await expect(requiredLineAt5000).toContainText(
    "Its bucket gives $400.00 / mo now.",
  );
  const requiredAt5000 = requiredMonthly(await requiredLineAt5000.innerText());
  expect(requiredAt5000.months).toBe(requiredAt2000.months);
  expect(requiredAt5000.dollars).toBeGreaterThan(requiredAt2000.dollars);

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

test("a bucket can be created, renamed, retyped, and restored", async ({
  page,
}) => {
  await signUp(page);
  await completeStarterSetup(page);
  await page.goto("/budgets");

  // --- Create -------------------------------------------------------------
  await page.getByRole("button", { name: "Add bucket", exact: true }).click();
  const createDialog = page.getByRole("dialog");
  await createDialog.getByLabel(/Name/).fill("Synthetic Pet Care");
  await createDialog.getByLabel(/Monthly amount/).fill("75");
  await createDialog
    .getByRole("button", { name: "Add bucket", exact: true })
    .click();
  await expect(createDialog).toBeHidden();
  const created = bucketRow(page, "Synthetic Pet Care");
  await expect(created).toContainText("$75.00");
  await expect(created).toContainText("Essential");
  // Buckets are archived, never deleted.
  await expect(page.getByRole("button", { name: /delete/i })).toHaveCount(0);

  // --- Rename -------------------------------------------------------------
  await created
    .getByRole("button", { name: "Edit Synthetic Pet Care", exact: true })
    .click();
  const renameDialog = page.getByRole("dialog");
  await renameDialog.getByLabel(/Name/).fill("Synthetic Pet Supplies");
  await renameDialog
    .getByRole("button", { name: "Save changes", exact: true })
    .click();
  await expect(renameDialog).toBeHidden();
  await expect(bucketRow(page, "Synthetic Pet Supplies")).toContainText(
    "$75.00",
  );
  await expect(
    page.getByText("Synthetic Pet Care", { exact: true }),
  ).toHaveCount(0);

  // --- Retype -------------------------------------------------------------
  await bucketRow(page, "Synthetic Pet Supplies")
    .getByRole("button", { name: "Edit Synthetic Pet Supplies", exact: true })
    .click();
  const retypeDialog = page.getByRole("dialog");
  await retypeDialog
    .getByLabel("Type", { exact: true })
    .selectOption({ label: "Discretionary spending" });
  await retypeDialog
    .getByRole("button", { name: "Save changes", exact: true })
    .click();
  await expect(retypeDialog).toBeHidden();
  const retyped = bucketRow(page, "Synthetic Pet Supplies");
  await expect(retyped).toContainText("Discretionary");
  await expect(retyped).not.toContainText("Essential");
  await expect(retyped).toContainText("$75.00");

  // --- Archive: no goal to name, and it leaves the active plan ------------
  await retyped
    .getByRole("button", {
      name: "Archive Synthetic Pet Supplies",
      exact: true,
    })
    .click();
  const confirm = page.getByRole("alertdialog");
  await confirm
    .getByRole("button", { name: "Archive bucket", exact: true })
    .click();
  await expect(confirm).toBeHidden();
  await expect(page.getByText("Archived buckets (1)")).toBeVisible();
  await expect(
    page.getByRole("button", {
      name: "Edit Synthetic Pet Supplies",
      exact: true,
    }),
  ).toHaveCount(0);

  // --- Restore: back in the plan with its name, type, and amount ----------
  await page.getByText("Archived buckets (1)").click();
  await page
    .getByRole("button", {
      name: "Restore Synthetic Pet Supplies",
      exact: true,
    })
    .click();
  await expect(page.getByText(/Archived buckets/)).toHaveCount(0);
  const restored = bucketRow(page, "Synthetic Pet Supplies");
  await expect(restored).toContainText("$75.00");
  await expect(restored).toContainText("Discretionary");

  // --- Dashboard: the same bucket at the same amount ----------------------
  await page.goto("/dashboard");
  const onDashboard = dashboardBucketRow(page, "Synthetic Pet Supplies");
  await expect(onDashboard).toContainText("(Discretionary)");
  await expect(onDashboard).toContainText("$75.00 planned");
});

test("a goal can be created, paused, archived, and relinked", async ({
  page,
}) => {
  await signUp(page);
  await completeStarterSetup(page);
  await page.goto("/goals");

  // --- Create, funded by the free Savings bucket --------------------------
  await page.getByRole("button", { name: "Add goal", exact: true }).click();
  const createDialog = page.getByRole("dialog");
  await createDialog.getByLabel(/Name/).fill("Synthetic Laptop Fund");
  await createDialog
    .getByLabel("Type", { exact: true })
    .selectOption({ label: "Future purchase" });
  await createDialog.getByLabel(/Target amount/).fill("1200");
  await createDialog.getByLabel("Target date (optional)").fill("2030-06-01");
  await createDialog
    .getByLabel("Funded by")
    .selectOption({ label: "Savings — $400.00 / mo" });
  await createDialog
    .getByRole("button", { name: "Add goal", exact: true })
    .click();
  await expect(createDialog).toBeHidden();
  const laptop = goalCard(page, "Synthetic Laptop Fund");
  await expect(laptop).toContainText("$0.00 / $1,200.00");
  await expect(laptop).toContainText("Funded by Savings · $400.00 / mo");
  await expect(laptop).toContainText("Projected completion");
  // Goals are archived, never deleted.
  await expect(page.getByRole("button", { name: /delete/i })).toHaveCount(0);

  await page.goto("/budgets");
  await expect(bucketRow(page, "Savings")).toContainText(
    "Funds Synthetic Laptop Fund",
  );

  // --- Pause: no projection, and the bucket keeps funding it --------------
  await page.goto("/goals");
  await goalCard(page, "Synthetic Laptop Fund")
    .getByRole("button", { name: "Pause Synthetic Laptop Fund", exact: true })
    .click();
  const paused = goalCard(page, "Synthetic Laptop Fund");
  await expect(paused).toContainText("Paused");
  await expect(paused).toContainText(
    "No projection while paused. Its bucket keeps its monthly amount.",
  );
  await expect(paused).toContainText("Funded by Savings · $400.00 / mo");
  await expect(paused).not.toContainText("Projected completion");

  await paused
    .getByRole("button", { name: "Resume Synthetic Laptop Fund", exact: true })
    .click();
  await expect(goalCard(page, "Synthetic Laptop Fund")).toContainText(
    "Projected completion",
  );

  // --- Archive Wedding Travel: it names and releases its bucket -----------
  await goalCard(page, "Wedding Travel")
    .getByRole("button", { name: "Archive Wedding Travel", exact: true })
    .click();
  const confirm = page.getByRole("alertdialog");
  await expect(confirm).toContainText("“Travel” will stop funding this goal.");
  await confirm
    .getByRole("button", { name: "Archive goal", exact: true })
    .click();
  await expect(confirm).toBeHidden();
  await expect(page.getByText("Archived goals (1)")).toBeVisible();
  await expect(goalCard(page, "Wedding Travel")).toHaveCount(0);

  await page.goto("/budgets");
  const freedTravel = bucketRow(page, "Travel");
  await expect(freedTravel).toContainText("$200.00");
  await expect(freedTravel).not.toContainText("Funds");

  // --- Relink: Savings to Travel in one save, never unfunded --------------
  await page.goto("/goals");
  await goalCard(page, "Synthetic Laptop Fund")
    .getByRole("button", { name: "Edit Synthetic Laptop Fund", exact: true })
    .click();
  const relinkDialog = page.getByRole("dialog");
  await relinkDialog
    .getByLabel("Funded by")
    .selectOption({ label: "Travel — $200.00 / mo" });
  await relinkDialog
    .getByRole("button", { name: "Save changes", exact: true })
    .click();
  await expect(relinkDialog).toBeHidden();
  const relinked = goalCard(page, "Synthetic Laptop Fund");
  await expect(relinked).toContainText("Funded by Travel · $200.00 / mo");
  await expect(relinked).not.toContainText("No funding source");
  await expect(relinked).toContainText("Projected completion");

  await page.goto("/budgets");
  await expect(bucketRow(page, "Travel")).toContainText(
    "Funds Synthetic Laptop Fund",
  );
  await expect(bucketRow(page, "Savings")).not.toContainText("Funds");
  await expect(bucketRow(page, "Savings")).toContainText("$400.00");
});

test("one user never sees another user's plan", async ({ browser }) => {
  // User A completes setup.
  const contextA = await browser.newContext();
  const pageA = await contextA.newPage();
  await signUp(pageA);
  await beginManualSetup(pageA);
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

test("a debt-payoff goal reads the linked debt and the bucket's monthly amount", async ({
  page,
}) => {
  await signUp(page);
  await completeStarterSetup(page);

  await page.goto("/debts");
  await page
    .getByRole("button", { name: "Add debt", exact: true })
    .first()
    .click();
  const debtDialog = page.getByRole("dialog");
  await debtDialog.getByLabel("Name").fill("Store card");
  await debtDialog.getByLabel("Balance").fill("2400");
  await debtDialog.getByLabel("Minimum payment").fill("75");
  await debtDialog.getByLabel("APR").fill("19.99");
  await debtDialog
    .getByRole("button", { name: "Add debt", exact: true })
    .click();
  await expect(debtDialog).toBeHidden();

  await page.goto("/goals");
  await page.getByRole("button", { name: "Add goal", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(/Name/).fill("Synthetic Card Payoff");
  await dialog
    .getByLabel("Type", { exact: true })
    .selectOption({ label: "Debt payoff" });
  await dialog.getByLabel("Starting balance").fill("100");
  await dialog.getByLabel("Paid so far").fill("0");
  await dialog.getByLabel("Linked debt").selectOption({ label: "Store card" });
  await dialog
    .getByLabel("Funded by")
    .selectOption({ label: "Debt Payments — $250.00 / mo" });
  await dialog.getByRole("button", { name: "Add goal", exact: true }).click();
  await expect(dialog).toBeHidden();

  const card = goalCard(page, "Synthetic Card Payoff");
  await expect(card).toContainText("Balance $2,400.00 on Store card");
  await expect(card).toContainText("Funded by Debt Payments · $250.00 / mo");
  await expect(card).toContainText("Projected completion");
  await expect(card).not.toContainText("Starting balance $100.00");
});
