import { test, expect } from "@playwright/test";
import { signUp } from "./helpers";
import {
  rightAligned,
  syntheticPdf,
  type SyntheticText,
} from "../src/lib/pdf/__tests__/synthetic-pdf";

/**
 * A statement imported as a PDF (rules.md Transactions #15): read in the
 * browser, mapped like a CSV, saved, and in the ledger with the year taken
 * from the statement period. The statement is synthetic: fictional
 * merchants and amounts, drawn by the test.
 *
 * Runs only when the build has statement onboarding switched on, as CI's
 * `e2e` job does.
 */

test.skip(
  process.env.NEXT_PUBLIC_STATEMENT_ONBOARDING !== "true",
  "Statement onboarding is switched off in this build.",
);

const FILE_NAME = "synthetic-statement.pdf";
// Printed on the statement but never part of a row; it must not leave the browser.
const SENTINEL = "ACCOUNT-SENTINEL-4Q";

function statementPdf(): Buffer {
  const row = (
    date: string,
    description: string,
    amount: string,
    y: number,
  ): SyntheticText[] => [
    { text: date, x: 72, y },
    { text: description, x: 130, y },
    rightAligned(amount, 540, y),
  ];
  const columns = (y: number): SyntheticText[] => [
    { text: "Date", x: 72, y },
    { text: "Description", x: 130, y },
    rightAligned("Amount", 540, y),
  ];
  return Buffer.from(
    syntheticPdf([
      [
        { text: "Synthetic Bank", x: 72, y: 750 },
        { text: SENTINEL, x: 360, y: 750 },
        { text: "September 1, 2026 through September 30, 2026", x: 72, y: 735 },
        ...row("09/01", "Beginning Balance", "500.00", 710),
        { text: "DEPOSITS AND ADDITIONS", x: 72, y: 690 },
        ...columns(675),
        ...row("09/15", "SYNTHETIC PAYROLL", "1,500.00", 660),
        { text: "Total Deposits and Additions", x: 130, y: 645 },
        rightAligned("$1,500.00", 540, 645),
        { text: "ELECTRONIC WITHDRAWALS", x: 72, y: 620 },
        ...columns(605),
        ...row("09/16", "SYNTHETIC POWER CO", "80.00", 590),
        ...row("09/22", "CORNER BAKERY", "12.50", 575),
        ...row("09/30", "Ending Balance", "1,907.50", 550),
      ],
    ]),
  );
}

test("a statement PDF is read in the browser, mapped, and saved", async ({
  page,
}) => {
  const bodies: string[] = [];
  page.on("request", (request) => {
    const body = request.postData();
    if (body) bodies.push(body);
  });

  await signUp(page);
  await page.goto("/accounts");
  await page
    .getByRole("button", { name: "Add account", exact: true })
    .first()
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(/^Name/).fill("Synthetic checking");
  await dialog.getByLabel(/Current balance|Amount owed/).fill("1907.50");
  await dialog
    .getByRole("button", { name: "Add account", exact: true })
    .click();
  await expect(dialog).toBeHidden();

  await page.goto("/imports");
  await page
    .getByRole("button", { name: "Import statements", exact: true })
    .click();
  await page
    .locator('input[type="file"]')
    .setInputFiles([
      { name: FILE_NAME, mimeType: "application/pdf", buffer: statementPdf() },
    ]);

  const card = page.getByRole("region", { name: FILE_NAME });
  // Balance and total lines are not transactions.
  await expect(card.getByText("3 transactions read")).toBeVisible();
  await card
    .getByLabel(/^Account/)
    .selectOption({ label: "Synthetic checking" });
  // The headings say the direction: pay in, the rest out.
  await expect(card.getByText("Money in $1,500.00")).toBeVisible();
  await expect(card.getByText("Money out $80.00")).toBeVisible();
  await card.getByRole("button", { name: "Yes, that's right" }).click();
  await expect(card.getByText("Confirmed.")).toBeVisible();

  await page
    .getByRole("button", { name: "Check transactions", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Save 3 transactions", exact: true })
    .click();
  await expect(page.getByText("Added 3 transactions.")).toBeVisible();

  await page.goto("/transactions?month=2026-09");
  const bakery = page.getByRole("row").filter({ hasText: "CORNER BAKERY" });
  await expect(bakery).toHaveCount(1);
  await expect(bakery).toContainText("$12.50");
  await expect(
    page.getByRole("row").filter({ hasText: "SYNTHETIC PAYROLL" }),
  ).toContainText("$1,500.00");

  // Only normalized rows left the browser: no file name, nothing unmapped.
  const sent = bodies.join("\n");
  expect(sent).toContain("CORNER BAKERY");
  expect(sent).not.toContain(FILE_NAME);
  expect(sent).not.toContain(SENTINEL);
  expect(sent).not.toContain("%PDF");
});
