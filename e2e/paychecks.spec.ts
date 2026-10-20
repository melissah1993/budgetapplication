import { test, expect, type Page } from "@playwright/test";
import { signUp } from "./helpers";

/**
 * Phase 3, pay schedules (criterion 3.1): define biweekly, semimonthly, and
 * monthly pay and see the paydays they produce, then edit, pause, and delete
 * them. Dates are relative to today; amounts are synthetic.
 */

const PAYCHECK_REQUIREMENT = "Your next paycheck date";

function utcDay(offsetDays: number): Date {
  const date = new Date();
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCDate(date.getUTCDate() + offsetDays);
  return date;
}

const iso = (date: Date) => date.toISOString().slice(0, 10);

/** As the app shows a payday: "Fri, Oct 30, 2026". */
const shown = (date: Date) =>
  date.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });

function scheduleRow(page: Page, name: string) {
  return page
    .getByRole("region", { name: "Pay schedules" })
    .getByRole("listitem")
    .filter({ has: page.getByText(name, { exact: true }) });
}

async function openAddDialog(page: Page) {
  await page
    .getByRole("button", { name: "Add pay schedule", exact: true })
    .first()
    .click();
  return page.getByRole("dialog");
}

test("pay schedules project their paydays and end Safe to Spend's horizon", async ({
  page,
}) => {
  await signUp(page);

  await page.goto("/dashboard");
  await expect(page.getByText(PAYCHECK_REQUIREMENT)).toBeVisible();

  await page.goto("/paychecks");
  await expect(page.getByText("No pay schedule yet")).toBeVisible();

  // --- Every two weeks, from a payday ten days out --------------------------
  const payday = utcDay(10);
  let dialog = await openAddDialog(page);
  await dialog.getByLabel(/^Name/).fill("Main job");
  await dialog.getByLabel(/^Take-home pay/).fill("1,850.75");
  // A payday is required for biweekly pay.
  await dialog
    .getByRole("button", { name: "Add pay schedule", exact: true })
    .click();
  await expect(dialog.getByText("Enter the date of a payday.")).toBeVisible();
  await dialog.getByLabel(/^A payday/).fill(iso(payday));
  await dialog
    .getByRole("button", { name: "Add pay schedule", exact: true })
    .click();
  await expect(dialog).toBeHidden();

  const main = scheduleRow(page, "Main job");
  await expect(main).toContainText("Every two weeks");
  await expect(main).toContainText("$1,850.75");
  await expect(main).toContainText(`Next payday ${shown(payday)}`);

  const upcoming = page.getByRole("region", { name: "Upcoming paydays" });
  await expect(upcoming).toContainText(shown(payday));
  await expect(upcoming).toContainText(shown(utcDay(24)));

  // --- Twice a month, the 1st and 15th, paid on the day ---------------------
  const today = utcDay(0);
  const nextMonth = (day: number) =>
    new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, day));

  dialog = await openAddDialog(page);
  await dialog.getByLabel(/^Name/).fill("Side work");
  await dialog
    .getByLabel(/^How often/)
    .selectOption({ label: "Twice a month" });
  await dialog.getByLabel(/^Take-home pay/).fill("400");
  await dialog.getByLabel(/^First payday/).selectOption({ label: "The 1st" });
  await dialog.getByLabel(/^Second payday/).selectOption({ label: "The 15th" });
  await dialog
    .getByLabel(/^When payday is on a weekend/)
    .selectOption({ label: "Paid on the weekend day" });
  await dialog
    .getByRole("button", { name: "Add pay schedule", exact: true })
    .click();
  await expect(dialog).toBeHidden();

  await expect(scheduleRow(page, "Side work")).toContainText(
    "Twice a month · the 1st and 15th",
  );
  await expect(upcoming).toContainText(shown(nextMonth(1)));
  await expect(upcoming).toContainText(shown(nextMonth(15)));

  // --- Once a month, on the last day ----------------------------------------
  dialog = await openAddDialog(page);
  await dialog.getByLabel(/^Name/).fill("Rental income");
  await dialog.getByLabel(/^How often/).selectOption({ label: "Once a month" });
  await dialog.getByLabel(/^Take-home pay/).fill("900");
  await dialog
    .getByLabel(/^Payday/)
    .selectOption({ label: "Last day of the month" });
  await dialog
    .getByLabel(/^When payday is on a weekend/)
    .selectOption({ label: "Paid on the weekend day" });
  await dialog
    .getByRole("button", { name: "Add pay schedule", exact: true })
    .click();
  await expect(dialog).toBeHidden();

  await expect(scheduleRow(page, "Rental income")).toContainText(
    "Once a month · the last day",
  );
  // The day before the 1st of the month after next: next month's last day.
  const lastOfNextMonth = new Date(
    Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 2, 0),
  );
  await expect(upcoming).toContainText(shown(lastOfNextMonth));

  // The dashboard no longer asks for a paycheck date.
  await page.goto("/dashboard");
  await expect(page.getByText("Not enough data yet")).toBeVisible();
  await expect(page.getByText(PAYCHECK_REQUIREMENT)).toHaveCount(0);

  // --- Edit the amount -------------------------------------------------------
  await page.goto("/paychecks");
  await page.getByRole("button", { name: "Edit Main job" }).click();
  dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel(/^Take-home pay/)).toHaveValue("1,850.75");
  await dialog.getByLabel(/^Take-home pay/).fill("1900");
  await dialog
    .getByRole("button", { name: "Save changes", exact: true })
    .click();
  await expect(dialog).toBeHidden();
  await expect(scheduleRow(page, "Main job")).toContainText("$1,900.00");

  // --- Pause: its paydays leave the upcoming list ----------------------------
  await page.getByRole("button", { name: "Pause Main job" }).click();
  await expect(scheduleRow(page, "Main job")).toContainText("Paused");
  await expect(upcoming.getByText("Main job")).toHaveCount(0);
  await page.getByRole("button", { name: "Resume Main job" }).click();
  await expect(upcoming.getByText("Main job").first()).toBeVisible();

  // --- Delete -----------------------------------------------------------------
  await page.getByRole("button", { name: "Delete Side work" }).click();
  dialog = page.getByRole("alertdialog");
  await dialog
    .getByRole("button", { name: "Delete schedule", exact: true })
    .click();
  await expect(dialog).toBeHidden();
  await expect(scheduleRow(page, "Side work")).toHaveCount(0);
  await expect(upcoming.getByText("Side work")).toHaveCount(0);
});

test("a payday is marked received, undone, and marked skipped", async ({
  page,
}) => {
  await signUp(page);

  // A payday three days ago, and the next one eleven days from now.
  const payday = utcDay(-3);
  const following = utcDay(11);
  await page.goto("/paychecks");
  const dialog = await openAddDialog(page);
  await dialog.getByLabel(/^Name/).fill("Main job");
  await dialog.getByLabel(/^Take-home pay/).fill("1850");
  await dialog.getByLabel(/^A payday/).fill(iso(payday));
  await dialog
    .getByRole("button", { name: "Add pay schedule", exact: true })
    .click();
  await expect(dialog).toBeHidden();

  const recent = page.getByRole("region", { name: "Recent paydays" });
  const label = `Main job, ${shown(payday)}`;
  await expect(recent).toContainText(shown(payday));
  await expect(recent).toContainText("$1,850.00 expected");

  // --- Received, for a little less than expected ------------------------------
  await recent.getByRole("button", { name: `Mark received: ${label}` }).click();
  const mark = page.getByRole("dialog");
  await expect(mark.getByLabel(/^Day it arrived/)).toHaveValue(iso(payday));
  await expect(mark.getByLabel(/^Amount that arrived/)).toHaveValue("1,850.00");
  await mark.getByLabel(/^Amount that arrived/).fill("1,842.50");
  await mark
    .getByRole("button", { name: "Mark received", exact: true })
    .click();
  await expect(mark).toBeHidden();
  await expect(recent).toContainText(`Received ${shown(payday)}`);
  await expect(recent).toContainText("$1,842.50");

  // The next payday is the following one.
  await expect(
    page.getByRole("region", { name: "Pay schedules" }),
  ).toContainText(`Next payday ${shown(following)}`);

  // --- Undo, then skipped -----------------------------------------------------
  await recent.getByRole("button", { name: `Undo: ${label}` }).click();
  await expect(
    recent.getByRole("button", { name: `Mark received: ${label}` }),
  ).toBeVisible();

  await recent.getByRole("button", { name: `Mark skipped: ${label}` }).click();
  await expect(recent).toContainText("Skipped");
  await expect(
    recent.getByRole("button", { name: `Undo: ${label}` }),
  ).toBeVisible();
});
