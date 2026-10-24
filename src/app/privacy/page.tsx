import type { Metadata } from "next";
import { LegalDocument } from "@/components/legal/legal-document";

export const metadata: Metadata = {
  title: "Privacy policy — Mission Control",
};

export default function PrivacyPolicyPage() {
  return (
    <LegalDocument title="Privacy policy">
      <p>
        Mission Control keeps the least information that still lets you see a
        projection of your own money. This page says what is collected, what is
        never collected, how long each kind of data is kept, and what deletion
        does not remove from backups.
      </p>

      <h2>What we collect</h2>
      <ul>
        <li>Your email address, so you can sign in and receive notices.</li>
        <li>
          A display name and timezone, so dates land on your calendar day.
        </li>
        <li>
          Accounts you add: a name, a type, an optional institution, the last
          four digits, and a balance.
        </li>
        <li>
          Transactions, bills, pay, budgets, goals, and debts you save,
          including amounts, dates, and descriptions.
        </li>
        <li>Merchant names and categorization rules you choose to remember.</li>
        <li>
          Audit events that record ids and status names, not amounts or
          descriptions.
        </li>
      </ul>

      <h2>What we never collect</h2>
      <ul>
        <li>Bank usernames, passwords, or other credentials.</li>
        <li>Full account numbers or routing numbers.</li>
        <li>
          Statement files. A file is read in your browser. Only the rows you
          approve are saved, under a label you choose, not the file name.
        </li>
        <li>
          Financial data in an analytics service, a third-party error monitor,
          or an AI service. None of those are installed. An error the app
          records itself is a route and an error name, not the page contents.
        </li>
      </ul>
      <p>
        Bank connections are not offered yet. When they are, you will connect
        through the provider&apos;s own screen. Mission Control will not see
        your bank password.
      </p>

      <h2>How long we keep it</h2>
      <ul>
        <li>Statement files are not kept.</li>
        <li>
          Import previews stay in the browser. Staged import rows are not
          stored.
        </li>
        <li>
          Transactions, accounts, the plan, and goals stay until you delete them
          or delete your account.
        </li>
        <li>
          A future bank token would be deleted when you disconnect, re-link, or
          delete the account. Revoked connection metadata would be kept 90 days,
          then deleted.
        </li>
        <li>Audit events stay until the account is deleted.</li>
        <li>
          Application logs follow the hosting provider&apos;s schedule and are
          not supposed to contain financial data.
        </li>
      </ul>
      <p>
        Deleting the account removes the sign-in and every row that belongs to
        it. One deletion record remains: a hash of the account id, the time, and
        a reason. It has no balance, description, or account number. You can
        download your data from Settings before you delete the account. That
        download is created when you ask for it and is not stored.
      </p>

      <h2>Backups</h2>
      <p>
        The database provider keeps backups on its own schedule. Daily backups
        are kept for a set number of days on paid plans, or point-in-time
        recovery when that is turned on. Deleted data stays in those backups
        until they age out, and it cannot be removed from them one row at a
        time. Backups are encrypted, access to them is controlled by the
        provider, and they are used only for disaster recovery. A restore
        re-applies pending deletions before the service opens again. The exact
        number of days follows the project&apos;s database plan.
      </p>
    </LegalDocument>
  );
}
