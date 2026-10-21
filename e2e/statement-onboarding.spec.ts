import { test, expect, type Page } from "@playwright/test";
import { signUp } from "./helpers";

function utcDay(offsetDays: number): Date {
  const date = new Date();
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCDate(date.getUTCDate() + offsetDays);
  return date;
}

const isoDate = (date: Date) => date.toISOString().slice(0, 10);

/** As the app shows a payday: "Fri, Oct 30, 2026". */
const shownPayday = (date: Date) =>
  date.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });

/**
 * ONB-13 and ONB-14: statement-first onboarding and the Imports page,
 * signed in against local Supabase (statement-onboarding.md §7,
 * beta-release-criteria.md Journey 6 and 2.5, 2.13, 2.22–2.24).
 *
 * Every account is new and every statement is synthetic: fictional
 * merchants, invented amounts, identifiers ending in 1234 and 5678.
 *
 * Runs only when the build has statement onboarding switched on, as CI's
 * `e2e` job does.
 */

test.skip(
  process.env.NEXT_PUBLIC_STATEMENT_ONBOARDING !== "true",
  "Statement onboarding is switched off in this build.",
);

// Values in columns the mapping leaves out. They must never leave the browser.
const BALANCE_SENTINEL = "98765.43";
const REFERENCE_SENTINEL = "REF-SENTINEL-7Q";
const FILE_NAMES = ["checking.csv", "savings.csv", "card.csv"];

const FULL_MONTHS = ["07", "08", "09"];

/** Checking: pay, a transfer to savings, a card payment, and three to review. */
function checkingCsv(): string {
  const rows = [...FULL_MONTHS, "10"].flatMap((m) => {
    const month = [
      `2026-${m}-02,TRANSFER TO SAVINGS 5678,-300.00,${BALANCE_SENTINEL}`,
      `2026-${m}-05,CITY GROCERY,-120.00,${BALANCE_SENTINEL}`,
      `2026-${m}-10,CARD SERVICES PAYMENT,-500.00,${BALANCE_SENTINEL}`,
      `2026-${m}-15,SYNTHETIC PAYROLL,2000.00,${BALANCE_SENTINEL}`,
    ];
    return m === "10"
      ? month
      : [
          ...month,
          `2026-${m}-28,SYNTHETIC PAYROLL,2000.00,${BALANCE_SENTINEL}`,
        ];
  });
  return [
    "Date,Description,Amount,Balance",
    ...rows,
    `2026-08-20,ZELLE FROM J,60.00,${BALANCE_SENTINEL}`,
    `2026-09-04,ATM CASH WITHDRAWAL,-100.00,${BALANCE_SENTINEL}`,
    `2026-09-12,ACME WIDGETS,-150.00,${BALANCE_SENTINEL}`,
  ].join("\n");
}

function savingsCsv(): string {
  return [
    "Date,Description,Amount",
    ...[...FULL_MONTHS, "10"].map(
      (m) => `2026-${m}-02,TRANSFER FROM CHECKING 1234,300.00`,
    ),
  ].join("\n");
}

/** Card: purchases, the payment from checking, and a refund; US dates. */
function cardCsv(): string {
  const rows = FULL_MONTHS.flatMap((m) => [
    `${m}/08/2026,CORNER CAFE,40.00,,${REFERENCE_SENTINEL}`,
    `${m}/11/2026,PAYMENT THANK YOU,,500.00,${REFERENCE_SENTINEL}`,
    `${m}/18/2026,STREAMFLIX SUBSCRIPTION,15.49,,${REFERENCE_SENTINEL}`,
    `${m}/21/2026,PAPER LANTERN BOOKS,30.00,,${REFERENCE_SENTINEL}`,
  ]);
  return [
    "Posted Date,Description,Debit,Credit,Reference",
    ...rows,
    `10/08/2026,CORNER CAFE,40.00,,${REFERENCE_SENTINEL}`,
    `10/11/2026,PAYMENT THANK YOU,,500.00,${REFERENCE_SENTINEL}`,
    `09/25/2026,PAPER LANTERN BOOKS,,10.00,${REFERENCE_SENTINEL}`,
  ].join("\n");
}

function file(name: string, text: string) {
  return { name, mimeType: "text/csv", buffer: Buffer.from(text, "utf8") };
}

async function addAccount(
  page: Page,
  fields: { name: string; type?: string; lastFour?: string; balance: string },
) {
  await page
    .getByRole("button", { name: /^Add (another )?account$/ })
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
  await expect(page.getByText(fields.name, { exact: true })).toBeVisible();
}

/** Maps one statement: its account, the sign check, and its period. */
async function mapStatement(
  page: Page,
  fileName: string,
  account: string,
  period?: { start: string; end: string },
) {
  const card = page.getByRole("region", { name: fileName });
  await card.getByLabel(/^Account/).selectOption({ label: account });
  await card.getByRole("button", { name: "Yes, that's right" }).click();
  await expect(card.getByText("Confirmed.")).toBeVisible();
  if (period) {
    await card.getByLabel("Statement starts").fill(period.start);
    await card.getByLabel("Statement ends").fill(period.end);
  }
}

function metric(page: Page, label: string) {
  return page
    .getByRole("list", { name: "What was read" })
    .getByRole("listitem")
    .filter({ hasText: label });
}

/** One open item in the review queue, by its description. */
function reviewItem(page: Page, description: string) {
  return page.getByRole("listitem").filter({ hasText: description });
}

function suggestion(page: Page, name: string) {
  return page
    .getByRole("list", { name: "Buckets in your plan" })
    .getByRole("listitem", { name, exact: true });
}

function bucketRow(page: Page, name: string) {
  return page
    .getByRole("listitem")
    .filter({ has: page.getByText(name, { exact: true }) });
}

function importItem(page: Page, label: RegExp) {
  return page
    .getByRole("list", { name: "Imports" })
    .getByRole("listitem", { name: label });
}

const CHECKING = "Everyday checking (•••• 1234)";
const PERIOD = { start: "2026-07-01", end: "2026-10-15" };

test("a plan suggested from statements is saved, and imports can be deleted and repeated", async ({
  page,
}) => {
  test.setTimeout(240_000);

  // Every request body the browser sends, for the privacy check at the end.
  const bodies: string[] = [];
  page.on("request", (request) => {
    const body = request.postData();
    if (body) bodies.push(body);
  });

  await signUp(page);

  // --- Choose the import path and agree to what is kept -------------------
  await page.getByRole("button", { name: "Begin setup", exact: true }).click();
  await page
    .getByRole("button", { name: "Import statements", exact: true })
    .click();
  await expect(page.getByText("never uploaded or stored")).toBeVisible();
  await page.getByRole("button", { name: "I understand", exact: true }).click();

  // --- Accounts ------------------------------------------------------------
  await addAccount(page, {
    name: "Everyday checking",
    lastFour: "1234",
    balance: "1500",
  });
  await addAccount(page, {
    name: "Rainy day",
    type: "Savings",
    lastFour: "5678",
    balance: "2400",
  });
  await addAccount(page, {
    name: "Travel card",
    type: "Credit card",
    balance: "600",
  });
  await page
    .getByRole("button", { name: "Continue to statements", exact: true })
    .click();

  // --- Statements: read on this device, one per account --------------------
  await page
    .locator('input[type="file"]')
    .setInputFiles([
      file("checking.csv", checkingCsv()),
      file("savings.csv", savingsCsv()),
      file("card.csv", cardCsv()),
    ]);
  await mapStatement(page, "checking.csv", CHECKING, PERIOD);
  await mapStatement(page, "savings.csv", "Rainy day (•••• 5678)", PERIOD);
  await mapStatement(page, "card.csv", "Travel card", PERIOD);
  await page
    .getByRole("button", { name: "Check transactions", exact: true })
    .click();

  // --- Check: matches, coverage, and the review queue ---------------------
  await expect(metric(page, "Transactions read")).toContainText("41");
  await expect(metric(page, "Duplicates skipped")).toContainText("0");
  await expect(metric(page, "Transfers matched")).toContainText("4");
  await expect(metric(page, "Card and loan payments matched")).toContainText(
    "4",
  );
  await expect(metric(page, "Refunds matched")).toContainText("1");
  await expect(metric(page, "To review")).toContainText("3");
  await expect(
    page.getByText(
      "Complete months, used for averages: Jul 2026, Aug 2026, Sep 2026.",
    ),
  ).toBeVisible();

  const zelle = reviewItem(page, "ZELLE FROM J");
  await zelle
    .getByLabel("It is", { exact: true })
    .selectOption({ label: "A reimbursement" });
  await zelle
    .getByLabel("For spending on", { exact: true })
    .selectOption({ label: "Dining & Coffee" });
  await zelle.getByRole("button", { name: "Save answer" }).click();

  const cash = reviewItem(page, "ATM CASH WITHDRAWAL");
  await cash
    .getByLabel("It is", { exact: true })
    .selectOption({ label: "Cash spending" });
  await cash.getByRole("button", { name: "Save answer" }).click();

  const acme = reviewItem(page, "ACME WIDGETS");
  await acme
    .getByLabel("Category", { exact: true })
    .selectOption({ label: "Shopping" });
  await acme.getByLabel(/Remember this category/).check();
  await acme.getByRole("button", { name: "Save answer" }).click();

  await expect(metric(page, "To review")).toContainText("0");
  await expect(page.getByText("All reviewed")).toBeVisible();
  await page
    .getByRole("button", { name: "See your spending", exact: true })
    .click();

  // --- Your spending: history, and what was not counted --------------------
  await expect(
    page.getByRole("heading", { name: "Your spending" }),
  ).toBeVisible();
  await expect(
    page.getByText("$900 moved between your accounts"),
  ).toBeVisible();
  await expect(page.getByText(/\$1,500 in card payments/)).toBeVisible();
  await expect(
    page.getByText("Partial months aren't averaged: Oct 2026."),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "See suggested plan", exact: true })
    .click();

  // --- Suggested plan: edit, combine, remove, and check against income ----
  await expect(
    page.getByRole("heading", { name: "Suggested plan" }),
  ).toBeVisible();
  await expect(suggestion(page, "Groceries")).toContainText("Suggested");
  await suggestion(page, "Groceries")
    .getByLabel("In your plan, a month")
    .fill("450");
  await suggestion(page, "Subscriptions")
    .getByLabel("Combine into another bucket")
    .selectOption({ label: "Dining & Coffee" });
  await expect(
    suggestion(page, "Dining & Coffee & Subscriptions"),
  ).toBeVisible();
  await suggestion(page, "Cash spending")
    .getByRole("button", { name: "Remove from plan" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Not in your plan" }),
  ).toBeVisible();

  await page.getByLabel("Take-home pay per paycheck").fill("300");
  await expect(page.getByText(/a month more than your income/)).toBeVisible();
  const continueToGoals = page.getByRole("button", {
    name: "Continue to goals",
    exact: true,
  });
  await expect(continueToGoals).toBeDisabled();
  await page
    .getByLabel(/I've seen that this plan is more than my income/)
    .check();
  await expect(continueToGoals).toBeEnabled();

  // ONB-15: the take-home figure becomes a pay schedule only when asked.
  // Incomplete payday details keep the plan from continuing.
  const payday = utcDay(10);
  await page.getByLabel("Save as my pay schedule").check();
  await expect(continueToGoals).toBeDisabled();
  await page.getByLabel("Pay schedule name").fill("Main job");
  await page.getByLabel(/^A payday/).fill(isoDate(payday));
  await expect(continueToGoals).toBeEnabled();

  // ONB-16: a ticked bill is saved; an unticked one is not.
  const streamflix = page.getByRole("checkbox", {
    name: "Streamflix Subscription",
    exact: true,
  });
  await expect(streamflix).not.toBeChecked();
  await expect(
    page.getByRole("listitem").filter({ has: streamflix }),
  ).toContainText("Paid by card");
  await streamflix.check();
  await expect(
    page.getByRole("checkbox", { name: "City Grocery", exact: true }),
  ).not.toBeChecked();
  await expect(continueToGoals).toBeEnabled();
  await continueToGoals.click();

  // --- Goals and Review: the existing steps --------------------------------
  await page
    .getByLabel("Funding bucket")
    .first()
    .selectOption({ label: "Savings" });
  await page.getByRole("button", { name: "Review plan", exact: true }).click();
  await expect(
    page.getByText(
      "41 transactions from 3 accounts will be saved with your plan; the files are not kept.",
    ),
  ).toBeVisible();
  await page.getByRole("button", { name: "Save plan", exact: true }).click();
  await expect(page.getByText("Setup complete")).toBeVisible();
  await expect(page.getByText("Add your pay schedule on")).toHaveCount(0);
  await expect(page.getByText("Add your recurring bills on Bills")).toHaveCount(
    0,
  );

  // --- The saved schedule projects its paydays (ONB-15) --------------------
  await page.goto("/paychecks");
  const schedule = page
    .getByRole("region", { name: "Pay schedules" })
    .getByRole("listitem")
    .filter({ has: page.getByText("Main job", { exact: true }) });
  await expect(schedule).toContainText("Every two weeks");
  await expect(schedule).toContainText("$300.00");
  await expect(schedule).toContainText(`Next payday ${shownPayday(payday)}`);
  await expect(
    page.getByRole("region", { name: "Upcoming paydays" }),
  ).toContainText(shownPayday(payday));

  await page.goto("/bills");
  await expect(
    page.getByText("Streamflix Subscription", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText("City Grocery")).toHaveCount(0);

  // --- The approved plan is the plan everywhere ----------------------------
  await page.goto("/budgets");
  await expect(bucketRow(page, "Groceries")).toContainText("$450.00");
  await expect(
    bucketRow(page, "Dining & Coffee & Subscriptions"),
  ).toContainText("$56.00");
  const savings = bucketRow(page, "Savings");
  await expect(savings).toContainText("$300.00");
  await expect(savings).toContainText("Funds Emergency Fund");
  await expect(page.getByText("Cash spending", { exact: true })).toHaveCount(0);

  await page.goto("/goals");
  await expect(
    page.getByRole("article", { name: "Emergency Fund" }),
  ).toContainText("Funded by Savings · $300.00 / mo");

  await page.goto("/dashboard");
  await expect(
    page
      .getByRole("region", { name: "Monthly planned allocation" })
      .getByRole("listitem")
      .filter({ hasText: /^Groceries \(/ }),
  ).toContainText("$450.00 planned");

  // --- The ledger: the approved transactions, once, totalled by hand ------
  // September: 7 checking rows, 1 savings, 5 card. Spending is the
  // purchases ($120 + $150 + $40 + $15.49 + $30) plus the confirmed $100
  // cash, less the $10 refund; card payments and transfers never count.
  await page.goto("/transactions?month=2026-09");
  await expect(
    page.getByRole("heading", { name: "September 2026" }),
  ).toBeVisible();
  await expect(page.getByText("13 transactions")).toBeVisible();
  const totals = page.getByRole("list", {
    name: "Totals for September 2026",
  });
  await expect(
    totals.getByRole("listitem").filter({ hasText: /^Spending/ }),
  ).toContainText("$445.49");
  await expect(
    totals.getByRole("listitem").filter({ hasText: /^Income/ }),
  ).toContainText("$4,000.00");
  await expect(
    totals.getByRole("listitem").filter({ hasText: /^Moved between accounts/ }),
  ).toContainText("$300.00");
  await page.getByLabel("Search this month").fill("acme");
  await expect(page.getByText("1 of 13 match")).toBeVisible();
  await expect(
    page.getByRole("row").filter({ hasText: "ACME WIDGETS" }),
  ).toContainText("Money out $150.00");

  // --- Correcting a transaction: totals follow, the bank's text stays ---
  // The $100 cash withdrawal was a move to another account after all.
  await page.getByLabel("Search this month").fill("");
  await page
    .getByRole("row")
    .filter({ hasText: "ATM CASH WITHDRAWAL" })
    .getByRole("button", { name: /^Edit / })
    .click();
  const edit = page.getByRole("dialog");
  await expect(edit).toContainText("Description from your bank");
  await edit
    .getByLabel("Type", { exact: true })
    .selectOption({ label: "Transfer out" });
  await edit.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(edit).toBeHidden();
  await expect(
    totals.getByRole("listitem").filter({ hasText: /^Spending/ }),
  ).toContainText("$345.49");
  await expect(
    totals.getByRole("listitem").filter({ hasText: /^Moved between accounts/ }),
  ).toContainText("$400.00");

  // Acme Widgets moves bucket, and is remembered for future imports.
  await page
    .getByRole("row")
    .filter({ hasText: "ACME WIDGETS" })
    .getByRole("button", { name: /^Edit / })
    .click();
  await edit
    .getByLabel("Bucket", { exact: true })
    .selectOption({ label: "Dining & Coffee & Subscriptions" });
  await edit.getByLabel(/on future imports/).check();
  await edit.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(edit).toBeHidden();
  await expect(
    page.getByRole("row").filter({ hasText: "ACME WIDGETS" }),
  ).toContainText("Dining & Coffee & Subscriptions");

  // --- Imports: the setup import, once -------------------------------------
  await page.goto("/imports");
  const setupImport = importItem(page, /^Statements imported during setup/);
  await expect(setupImport).toContainText("41 transactions");
  await expect(setupImport).toContainText("During setup");
  await expect(setupImport).toContainText(CHECKING);

  // The same statement again adds nothing (criterion 2.5).
  await importChecking(page);
  await expect(
    page.getByText("Every transaction is already here"),
  ).toBeVisible();
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await page.getByRole("button", { name: "Back", exact: true }).click();

  // --- Delete the import: its rows go, the plan stays (criterion 2.24) ----
  await importItem(page, /^Statements imported during setup/)
    .getByRole("button", { name: /^Delete Statements imported during setup/ })
    .click();
  const confirm = page.getByRole("alertdialog");
  await expect(confirm).toContainText(
    "Your plan, buckets, and goals don't change",
  );
  await confirm
    .getByRole("button", { name: "Delete import", exact: true })
    .click();
  await expect(confirm).toBeHidden();
  await expect(
    page.getByText("Deleted the import and its 41 transactions."),
  ).toBeVisible();
  await expect(page.getByText("No imports yet")).toBeVisible();

  await page.goto("/budgets");
  await expect(bucketRow(page, "Groceries")).toContainText("$450.00");

  // --- Import after onboarding, then the same file twice (ONB-14) ---------
  await page.goto("/imports");
  await importChecking(page);
  await page
    .getByRole("button", { name: "Save 22 transactions", exact: true })
    .click();
  await expect(page.getByText("Added 22 transactions.")).toBeVisible();
  const later = importItem(page, /^Statements imported \d{4}-\d{2}-\d{2}$/);
  await expect(later).toContainText("22 transactions");
  await expect(later).toContainText("Imported");

  await importChecking(page);
  await expect(
    page.getByText("Every transaction is already here"),
  ).toBeVisible();

  // --- Privacy: only normalized rows ever left the browser (2.13) ---------
  const sent = bodies.join("\n");
  expect(sent).toContain("CITY GROCERY");
  for (const name of FILE_NAMES) expect(sent).not.toContain(name);
  expect(sent).not.toContain(BALANCE_SENTINEL);
  expect(sent).not.toContain(REFERENCE_SENTINEL);
});

/** From the Imports list to the checked statement, for the checking file. */
async function importChecking(page: Page) {
  await page
    .getByRole("button", { name: "Import statements", exact: true })
    .click();
  await page
    .locator('input[type="file"]')
    .setInputFiles([file("checking.csv", checkingCsv())]);
  await mapStatement(page, "checking.csv", CHECKING);
  await page
    .getByRole("button", { name: "Check transactions", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Check transactions" }),
  ).toBeVisible();
}
