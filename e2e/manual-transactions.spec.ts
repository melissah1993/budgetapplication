import { test, expect, type Page } from "@playwright/test";
import { signUp } from "./helpers";

/**
 * Transactions typed in by hand (rules.md Transactions #14): a purchase is
 * spending, a card payment is saved on both accounts and is not, and a
 * voided entry stops counting. Synthetic names and amounts only.
 */

async function addAccount(
  page: Page,
  fields: { name: string; type?: string; balance: string },
) {
  await page.goto("/accounts");
  await page
    .getByRole("button", { name: "Add account", exact: true })
    .first()
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(/^Name/).fill(fields.name);
  if (fields.type) {
    await dialog.getByLabel("Type").selectOption({ label: fields.type });
  }
  await dialog.getByLabel(/Current balance|Amount owed/).fill(fields.balance);
  await dialog
    .getByRole("button", { name: "Add account", exact: true })
    .click();
  await expect(dialog).toBeHidden();
}

async function addTransaction(
  page: Page,
  fields: {
    description: string;
    kind?: string;
    to?: string;
    amount: string;
  },
) {
  await page
    .getByRole("button", { name: "Add transaction", exact: true })
    .first()
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(/^Description/).fill(fields.description);
  await dialog
    .getByLabel(/^Account/)
    .selectOption({ label: "Synthetic checking" });
  if (fields.kind) {
    await dialog
      .getByLabel(/^What happened/)
      .selectOption({ label: fields.kind });
  }
  if (fields.to) {
    await dialog.getByLabel(/^To account/).selectOption({ label: fields.to });
  }
  await dialog.getByLabel(/^Amount/).fill(fields.amount);
  await dialog
    .getByRole("button", { name: "Add transaction", exact: true })
    .click();
  await expect(dialog).toBeHidden();
}

function spendingTotal(page: Page) {
  return page
    .getByRole("list", { name: /^Totals for/ })
    .getByRole("listitem")
    .filter({ has: page.getByText("Spending", { exact: true }) });
}

test("a user adds, sees, and voids transactions by hand", async ({ page }) => {
  await signUp(page);
  await addAccount(page, { name: "Synthetic checking", balance: "900" });
  await addAccount(page, {
    name: "Synthetic card",
    type: "Credit card",
    balance: "300",
  });

  await page.goto("/transactions");
  await expect(page.getByText("No transactions yet")).toBeVisible();

  await addTransaction(page, {
    description: "Synthetic bakery",
    amount: "12.50",
  });
  const bakery = page.getByRole("row").filter({ hasText: "Synthetic bakery" });
  await expect(bakery).toHaveCount(1);
  await expect(bakery).toContainText("Purchase");
  await expect(bakery).toContainText("$12.50");
  await expect(spendingTotal(page)).toContainText("$12.50");

  // A card payment lands on both accounts and is never spending.
  await addTransaction(page, {
    description: "Synthetic card payment",
    kind: "Credit card payment",
    to: "Synthetic card",
    amount: "200",
  });
  const payment = page
    .getByRole("row")
    .filter({ hasText: "Synthetic card payment" });
  await expect(payment).toHaveCount(2);
  await expect(payment.filter({ hasText: "Synthetic checking" })).toHaveCount(
    1,
  );
  await expect(payment.filter({ hasText: "Synthetic card" })).toHaveCount(2);
  await expect(spendingTotal(page)).toContainText("$12.50");

  // Voiding the purchase keeps the row, marked, and it stops counting.
  await page.getByRole("button", { name: /^Edit Synthetic bakery/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Void entry" }).click();
  await dialog.getByRole("button", { name: "Void entry" }).click();
  await expect(dialog).toBeHidden();
  await expect(bakery).toContainText("Voided");
  await expect(spendingTotal(page)).toContainText("$0.00");
});
