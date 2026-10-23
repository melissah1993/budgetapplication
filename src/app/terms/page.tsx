import type { Metadata } from "next";
import { LegalDocument } from "@/components/legal/legal-document";

export const metadata: Metadata = {
  title: "Terms — Mission Control",
};

export default function TermsPage() {
  return (
    <LegalDocument title="Terms">
      <p>
        Mission Control is a personal finance decision-support app. These terms
        cover use of the service.
      </p>

      <h2>Projections are estimates</h2>
      <p>
        Safe to Spend, payoff dates, and other figures are projections from the
        information on file and the rules shown in the product. They are not
        guarantees, and they are not advice to buy, borrow, or invest.
      </p>

      <h2>Your account</h2>
      <p>
        You keep the email and password for your account. You can download every
        stored row from Settings. You can delete the account from Settings by
        entering your password. Deletion removes your sign-in and your rows, and
        leaves the deletion record described in the privacy policy.
      </p>
      <p>
        A paid plan, when one is offered, is shown with its price before you
        confirm. Creating an account does not charge you.
      </p>

      <h2>Acceptable use</h2>
      <p>
        Use the service for your own finances. Do not try to read or change
        another person&apos;s data. Do not send anyone else&apos;s bank
        credentials. Mission Control does not ask for bank credentials.
      </p>
    </LegalDocument>
  );
}
