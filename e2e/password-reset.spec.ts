import { test, expect, type Browser, type Page } from "@playwright/test";
import { signUp, TEST_PASSWORD } from "./helpers";

// Synthetic accounts only. Reset emails are read from the local Supabase mail
// catcher (Mailpit), which exists only while `supabase start` is running.
const MAIL_API = "http://127.0.0.1:54324/api/v1";
const NEW_PASSWORD = "synthetic-password-2";

interface MailSummary {
  ID: string;
}

/** The reset link from the newest email to `email` that is not in `seen`. */
async function resetLink(
  page: Page,
  email: string,
  seen: Set<string> = new Set(),
): Promise<string> {
  let link: string | null = null;
  await expect
    .poll(
      async () => {
        const search = await page.request.get(`${MAIL_API}/search`, {
          params: { query: `to:"${email}"` },
        });
        if (!search.ok()) return null;
        const { messages } = (await search.json()) as {
          messages: MailSummary[];
        };
        const fresh = messages.find((message) => !seen.has(message.ID));
        if (!fresh) return null;
        const message = await page.request.get(
          `${MAIL_API}/message/${fresh.ID}`,
        );
        const { HTML } = (await message.json()) as { HTML: string };
        const href = HTML.match(/href="([^"]*\/auth\/v1\/verify[^"]*)"/)?.[1];
        if (!href) return null;
        seen.add(fresh.ID);
        link = href.replaceAll("&amp;", "&");
        return link;
      },
      { timeout: 30_000 },
    )
    .not.toBeNull();
  return link!;
}

async function requestReset(page: Page, email: string) {
  await page.goto("/login");
  await page.getByRole("link", { name: "Forgot your password?" }).click();
  // The sign-in form also has an Email field; wait for the swap.
  await expect(
    page.getByRole("heading", { name: "Reset your password" }),
  ).toBeVisible();
  await page.getByLabel(/Email/).fill(email);
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(
    page.getByText(/If an account exists for that email/),
  ).toBeVisible();
}

async function saveNewPassword(page: Page, password: string) {
  await expect(
    page.getByRole("heading", { name: "Choose a new password" }),
  ).toBeVisible();
  await page.getByLabel("New password").fill(password);
  await page.getByLabel("Confirm password").fill(password);
  await page.getByRole("button", { name: "Save new password" }).click();
}

async function signIn(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel(/Email/).fill(email);
  await page.getByLabel(/Password/).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

async function freshPage(browser: Browser): Promise<Page> {
  const context = await browser.newContext({
    baseURL: "http://localhost:3000",
  });
  return context.newPage();
}

test("a reset link saves a new password once", async ({ page }) => {
  const email = await signUp(page);
  await page.context().clearCookies();

  await requestReset(page, email);
  const link = await resetLink(page, email);

  await page.goto(link);
  await saveNewPassword(page, NEW_PASSWORD);
  await expect(page).toHaveURL(/\/setup/);

  // The same link again: no form, and no sign-in.
  await page.context().clearCookies();
  await page.goto(link);
  await expect(
    page.getByText(/This reset link was already used or has expired/),
  ).toBeVisible();
  await expect(page.getByLabel("New password")).toHaveCount(0);

  await signIn(page, email, TEST_PASSWORD);
  await expect(page).toHaveURL(/\/login/);
  await signIn(page, email, NEW_PASSWORD);
  await expect(page).toHaveURL(/\/setup/);

  // An ordinary sign-in does not get the form.
  await page.goto("/login/update-password");
  await expect(
    page.getByText(/This reset link was already used or has expired/),
  ).toBeVisible();
  await expect(page.getByLabel("New password")).toHaveCount(0);
});

test("a newer link works after an earlier one was opened elsewhere", async ({
  page,
  browser,
}) => {
  const email = await signUp(page);
  await page.context().clearCookies();
  const seen = new Set<string>();

  // Opened on one device and abandoned before saving.
  await requestReset(page, email);
  await page.goto(await resetLink(page, email, seen));
  await expect(
    page.getByRole("heading", { name: "Choose a new password" }),
  ).toBeVisible();

  // A second request, opened on another device within the 15 minutes. Local
  // Supabase sends one email per address per second (`max_frequency`); a
  // request inside that window gets the same notice but no email.
  await page.waitForTimeout(1_500);
  const other = await freshPage(browser);
  await requestReset(other, email);
  await other.goto(await resetLink(other, email, seen));
  await saveNewPassword(other, NEW_PASSWORD);
  await expect(other).toHaveURL(/\/setup/);

  // The earlier opening can no longer save a password.
  await saveNewPassword(page, "synthetic-password-3");
  await expect(
    page.getByText(/This reset link was already used or has expired/),
  ).toBeVisible();

  await other.context().clearCookies();
  await signIn(other, email, NEW_PASSWORD);
  await expect(other).toHaveURL(/\/setup/);
  await other.context().close();
});
