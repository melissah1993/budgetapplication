import { test, expect, type Page } from "@playwright/test";
import { signUp } from "./helpers";

/**
 * Phase 3, recurring bills (criteria 3.4 and 3.5): add bills with an
 * amount, due date, funding account, and essential or optional; see autopay
 * and funding as separate facts; see what's due before the next payday;
 * and see Safe to Spend show its amount once every input exists.
 * Dates are relative to today; amounts are synthetic.
 */

const BILLS_REQUIREMENT = "Your recurring bills";

function utcDay(offsetDays: number): Date {
  const date = new Date();
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCDate(date.getUTCDate() + offsetDays);
  return date;
}

const iso = (date: Date) => date.toISOString().slice(0, 10);

/** As the app names a paycheck: "Oct 30". */
const monthDay = (date: Date) =>
  date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });

/** As the app shows a date: "Fri, Oct 30, 2026". */
const shown = (date: Date) =>
  date.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });

/** The due-day option for a day of the month, as the dialog lists it. */
const dueDayOption = (day: number) => {
  if (day === 31) return "Last day of the month";
  const teen = day % 100 >= 11 && day % 100 <= 13;
  const suffix = teen
    ? "th"
    : (({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[day % 10] ??
      "th");
  return `The ${day}${suffix}`;
};

function billRow(page: Page, name: string) {
  return page
    .getByRole("region", { name: "Recurring bills" })
    .getByRole("listitem")
    .filter({ has: page.getByText(name, { exact: true }) });
}

async function openAddBill(page: Page) {
  await page
    .getByRole("button", { name: "Add bill", exact: true })
    .first()
    .click();
  return page.getByRole("dialog");
}

test("bills record what's due, from which account, and feed Safe to Spend", async ({
  page,
}) => {
  await signUp(page);

  // --- An account to pay from, and paydays two days ago and in 12 days ------
  await page.goto("/accounts");
  await page
    .getByRole("button", { name: "Add account", exact: true })
    .first()
    .click();
  let dialog = page.getByRole("dialog");
  await dialog.getByLabel(/^Name/).fill("Everyday checking");
  await dialog.getByLabel(/Last four digits/).fill("1234");
  await dialog.getByLabel(/Current balance/).fill("2500");
  await dialog
    .getByRole("button", { name: "Add account", exact: true })
    .click();
  await expect(dialog).toBeHidden();

  const payday = utcDay(-2);
  const nextPayday = utcDay(12);
  await page.goto("/paychecks");
  await page
    .getByRole("button", { name: "Add pay schedule", exact: true })
    .first()
    .click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel(/^Name/).fill("Main job");
  await dialog.getByLabel(/^Take-home pay/).fill("2000");
  await dialog.getByLabel(/^A payday/).fill(iso(payday));
  await dialog
    .getByRole("button", { name: "Add pay schedule", exact: true })
    .click();
  await expect(dialog).toBeHidden();

  await page.goto("/dashboard");
  await expect(page.getByText(BILLS_REQUIREMENT)).toBeVisible();

  // --- A monthly bill due in three days, on autopay -------------------------
  await page.goto("/bills");
  await expect(page.getByText("No bills yet")).toBeVisible();

  const rentDue = utcDay(3);
  dialog = await openAddBill(page);
  await dialog.getByLabel(/^Name/).fill("Rent");
  await dialog.getByLabel(/^Amount due/).fill("1,450");
  await dialog
    .getByLabel(/^Due day/)
    .selectOption({ label: dueDayOption(rentDue.getUTCDate()) });
  // The account is required.
  await dialog.getByRole("button", { name: "Add bill", exact: true }).click();
  await expect(
    dialog.getByText("Choose the account it's paid from."),
  ).toBeVisible();
  await dialog
    .getByLabel(/^Paid from/)
    .selectOption({ label: "Everyday checking •••• 1234" });
  await dialog.getByLabel(/Paid automatically/).check();
  await dialog.getByRole("button", { name: "Add bill", exact: true }).click();
  await expect(dialog).toBeHidden();

  const rent = billRow(page, "Rent");
  await expect(rent).toContainText("$1,450.00");
  await expect(rent).toContainText("/ month");
  await expect(rent).toContainText("Essential");
  await expect(rent).toContainText("Paid from Everyday checking •••• 1234");
  await expect(rent).toContainText(`Next due ${shown(rentDue)}`);
  // Autopay and funding are separate facts (3.5).
  await expect(rent).toContainText("Autopay on");
  // Funded from the last payday before it's due (US-072).
  await expect(rent).toContainText(
    `Planned from the ${monthDay(payday)} paycheck`,
  );
  await expect(rent).toContainText("From the last payday before it's due");

  const dueSoon = page.getByRole("region", {
    name: "Due before your next payday",
  });
  await expect(dueSoon).toContainText(shown(rentDue));
  await expect(dueSoon).toContainText(`$1,450.00 due by ${shown(nextPayday)}`);

  // --- A yearly, optional bill that varies, due months from now -------------
  const later = utcDay(75);
  dialog = await openAddBill(page);
  await dialog.getByLabel(/^Name/).fill("Car registration");
  await dialog
    .getByRole("combobox", { name: /^Amount/ })
    .selectOption({ label: "It varies" });
  await dialog.getByLabel(/^Conservative estimate/).fill("210");
  await dialog.getByLabel(/^How often/).selectOption({ label: "Every year" });
  await dialog.getByLabel(/^Due day/).selectOption({ label: "The 1st" });
  await dialog.getByLabel(/^Due month/).selectOption({
    label: later.toLocaleDateString("en-US", {
      month: "short",
      timeZone: "UTC",
    }),
  });
  await dialog
    .getByLabel(/^Paid from/)
    .selectOption({ label: "Everyday checking •••• 1234" });
  await dialog.getByLabel(/^Kind of bill/).selectOption({ label: "Optional" });
  await dialog.getByRole("button", { name: "Add bill", exact: true }).click();
  await expect(dialog).toBeHidden();

  const registration = billRow(page, "Car registration");
  await expect(registration).toContainText("$210.00");
  await expect(registration).toContainText("/ year");
  await expect(registration).toContainText("Estimate");
  await expect(registration).toContainText("Optional");
  await expect(registration).toContainText("Autopay off");
  // Not due before the next payday.
  await expect(dueSoon.getByText("Car registration")).toHaveCount(0);

  // --- Safe to Spend: $2,500 checking, rent $1,450 due inside the horizon ---
  await page.goto("/dashboard");
  await expect(page.getByText("Inputs on file")).toHaveCount(0);
  await expect(page.getByText("Not enough data yet")).toHaveCount(0);
  const safeToSpend = page.getByRole("region", { name: "Safe to spend" });
  await expect(safeToSpend.getByText("$1,050.00")).toBeVisible();
  await expect(safeToSpend.getByText("until your next paycheck")).toBeVisible();
  await expect(safeToSpend.getByText("Rent")).toBeVisible();
  await expect(safeToSpend.getByText("-$1,450.00")).toBeVisible();

  // --- Edit, pause, and delete ----------------------------------------------
  await page.goto("/bills");
  await page.getByRole("button", { name: "Edit Rent" }).click();
  dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel(/^Amount due/)).toHaveValue("1,450.00");
  await dialog.getByLabel(/^Amount due/).fill("1500");
  await dialog
    .getByRole("button", { name: "Save changes", exact: true })
    .click();
  await expect(dialog).toBeHidden();
  await expect(billRow(page, "Rent")).toContainText("$1,500.00");

  await page.getByRole("button", { name: "Pause Rent" }).click();
  await expect(billRow(page, "Rent")).toContainText("Paused");
  await expect(dueSoon.getByText("Rent")).toHaveCount(0);
  await page.getByRole("button", { name: "Resume Rent" }).click();
  await expect(dueSoon.getByText("Rent")).toBeVisible();

  await page.getByRole("button", { name: "Delete Car registration" }).click();
  dialog = page.getByRole("alertdialog");
  await dialog
    .getByRole("button", { name: "Delete bill", exact: true })
    .click();
  await expect(dialog).toBeHidden();
  await expect(billRow(page, "Car registration")).toHaveCount(0);

  // --- The paycheck shows the bill it covers and what's left ----------------
  await page.goto("/paychecks");
  const covered = page.getByRole("list", {
    name: `Bills covered by Main job, ${shown(payday)}`,
  });
  await expect(covered).toContainText(`Rent, due ${monthDay(rentDue)}`);
  await expect(covered).toContainText("$1,500.00");
  await expect(
    page.getByRole("region", { name: "Recent paydays" }),
  ).toContainText("$500.00 left after bills");
});
