import { test, expect } from "@playwright/test";
import { signUp } from "./helpers";

/**
 * Phase 5, criterion 5.1: add a debt with a balance, APR, and minimum
 * payment, then edit each. Synthetic amounts only.
 */
test("a debt records its balance, APR, and minimum payment", async ({
  page,
}) => {
  await signUp(page);
  await page.goto("/debts");

  await page
    .getByRole("button", { name: "Add debt", exact: true })
    .first()
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name").fill("Store card");
  await dialog.getByLabel("Balance").fill("2400");
  await dialog.getByLabel("Minimum payment").fill("75");
  await dialog.getByLabel("APR").fill("19.99");
  await dialog.getByRole("button", { name: "Add debt", exact: true }).click();
  await expect(dialog).toBeHidden();

  await expect(page.getByRole("heading", { name: "Store card" })).toBeVisible();
  await expect(
    page.getByText("$2,400.00 owed", { exact: false }),
  ).toBeVisible();
  await expect(
    page.getByText("$75.00 minimum", { exact: false }),
  ).toBeVisible();
  await expect(page.getByText("19.99% APR", { exact: false })).toBeVisible();
  await expect(
    page.getByText("Estimated payoff in 47 months", { exact: false }),
  ).toBeVisible();

  await page
    .getByRole("button", { name: "Edit Store card", exact: true })
    .click();
  const edit = page.getByRole("dialog");
  await edit.getByLabel("Balance").fill("2300");
  await edit.getByLabel("Minimum payment").fill("80");
  await edit.getByLabel("APR").fill("21.99");
  await edit.getByRole("button", { name: "Save debt", exact: true }).click();
  await expect(edit).toBeHidden();

  await expect(
    page.getByText("$2,300.00 owed", { exact: false }),
  ).toBeVisible();
  await expect(
    page.getByText("$80.00 minimum", { exact: false }),
  ).toBeVisible();
  await expect(page.getByText("21.99% APR", { exact: false })).toBeVisible();
  await expect(
    page.getByText("Estimated payoff in 42 months", { exact: false }),
  ).toBeVisible();
});

function utcDaysFromToday(days: number): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/**
 * Criterion 5.7: a deferred-interest balance is flagged inside the 60-day
 * mark. The date stays in that band whether today is read in UTC or in the
 * default America/New_York profile timezone.
 */
test("a deferred-interest balance is flagged before it expires", async ({
  page,
}) => {
  await signUp(page);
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

  await page
    .getByRole("button", {
      name: "Add promotional balance to Store card",
      exact: true,
    })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Remaining balance").fill("300");
  await dialog.getByLabel("Expires").fill(utcDaysFromToday(45));
  await expect(
    dialog.getByRole("checkbox", { name: "Deferred interest" }),
  ).toBeChecked();
  await dialog
    .getByRole("button", { name: "Add promotional balance", exact: true })
    .click();
  await expect(dialog).toBeHidden();

  await expect(page.getByText("inside the 60-day warning")).toBeVisible();
  await expect(page.getByText("60-day warning", { exact: true })).toBeVisible();
  await expect(page.getByText("$300.00", { exact: false })).toBeVisible();
});
