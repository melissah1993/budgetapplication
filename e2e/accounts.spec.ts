import { test, expect, type Page } from "@playwright/test";
import { diagnoseStaleSave, signUp, browserLogs } from "./helpers";

/**
 * Phase 2, accounts: add, edit, and close accounts in a real signed-in
 * session, and see Safe to Spend's checklist react. Synthetic amounts only.
 */

const ACCOUNT_REQUIREMENT =
  "A checking or cash account with its current balance";

/** The row for an open account on the Accounts screen. */
function accountRow(page: Page, name: string) {
  return page
    .getByRole("listitem")
    .filter({ has: page.getByText(name, { exact: true }) });
}

async function addAccount(
  page: Page,
  fields: { name: string; type?: string; lastFour?: string; balance: string },
) {
  await page
    .getByRole("button", { name: "Add account", exact: true })
    .first()
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(/^Name/).fill(fields.name);
  if (fields.type) {
    await dialog.getByLabel("Type").selectOption({ label: fields.type });
  }
  if (fields.lastFour) {
    await dialog.getByLabel(/Last four digits/).fill(fields.lastFour);
  }
  await dialog.getByLabel(/Current balance|Amount owed/).fill(fields.balance);
  await dialog
    .getByRole("button", { name: "Add account", exact: true })
    .click();
  await expect(dialog).toBeHidden();
}

// TEMPORARY flake diagnosis: the browser's console when a test fails.
test.afterEach(async ({ page }, testInfo) => {
  if (testInfo.status === testInfo.expectedStatus) return;
  const logs = browserLogs.get(page) ?? [];
  console.log(
    `BROWSER-LOG ${testInfo.title}:\n  ${logs.slice(-40).join("\n  ")}`,
  );
});

test("accounts feed Safe to Spend's checklist and keep only four digits", async ({
  page,
}) => {
  await signUp(page);

  // Before any account, Safe to Spend lists an account as missing.
  await page.goto("/dashboard");
  await expect(page.getByText(ACCOUNT_REQUIREMENT)).toBeVisible();

  await page.goto("/accounts");
  await expect(page.getByText("No accounts yet")).toBeVisible();

  // --- Add a checking account and a credit card -----------------------------
  await addAccount(page, {
    name: "Everyday checking",
    lastFour: "1234",
    balance: "1500",
  });
  await addAccount(page, {
    name: "Travel card",
    type: "Credit card",
    balance: "3400",
  });

  const checking = accountRow(page, "Everyday checking");
  await expect(checking).toContainText("•••• 1234");
  await expect(checking).toContainText("$1500.00");
  await expect(checking).toContainText("Balance as of");
  await expect(
    page.getByRole("heading", { name: "Spendable cash" }),
  ).toBeVisible();
  await expect(accountRow(page, "Travel card")).toContainText("$3400.00 owed");

  // The dashboard no longer lists an account as missing.
  await page.goto("/dashboard");
  await expect(page.getByText("Not enough data yet")).toBeVisible();
  await expect(page.getByText(ACCOUNT_REQUIREMENT)).toHaveCount(0);

  // --- Edit: a full account number is refused --------------------------------
  await page.goto("/accounts");
  await accountRow(page, "Everyday checking")
    .getByRole("button", { name: "Edit Everyday checking", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  // The field stops at four characters; a non-digit still reaches the server
  // and must be refused there.
  await dialog.getByLabel(/Last four digits/).fill("12a4");
  await dialog
    .getByRole("button", { name: "Save changes", exact: true })
    .click();
  await expect(dialog).toContainText("Enter only the last four digits.");
  await dialog.getByLabel(/Last four digits/).fill("5678");
  await dialog
    .getByRole("button", { name: "Save changes", exact: true })
    .click();
  await expect(dialog).toBeHidden();
  await expect(accountRow(page, "Everyday checking")).toContainText(
    "•••• 5678",
  );

  // --- Close: the account leaves the totals but stays in history -----------
  await accountRow(page, "Everyday checking")
    .getByRole("button", { name: "Close Everyday checking", exact: true })
    .click();
  const confirm = page.getByRole("alertdialog");
  await diagnoseStaleSave(
    page,
    "/accounts",
    { body: '"closed":[{', text: "Closed accounts (1)" },
    async () => {
      await expect(confirm).toBeHidden();
      await expect(page.getByText("Closed accounts (1)")).toBeVisible();
    },
    () =>
      confirm
        .getByRole("button", { name: "Close account", exact: true })
        .click(),
  );
  await expect(
    page.getByRole("heading", { name: "Spendable cash" }),
  ).toHaveCount(0);

  // With its only spendable account closed, Safe to Spend needs one again.
  await page.goto("/dashboard");
  await expect(page.getByText(ACCOUNT_REQUIREMENT)).toBeVisible();
});
