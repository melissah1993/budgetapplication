/**
 * Merchant normalization (ONB-6; statement-onboarding.md §6.1). Turns a raw
 * bank description into a stable key for matching — the same coffee shop
 * whether the processor wrote `SQ *CORNER CAFE #0412 SEATTLE WA` or
 * `CORNER CAFE 0412` — and a readable name to show.
 *
 * Deterministic and dictionary-free, so it is safe to use for refund
 * matching and remembered rules. Dedup never uses it: a stored hash must not
 * change when this does (src/domain/ingestion/dedup.ts).
 */

export interface NormalizedMerchant {
  /** Uppercase words separated by single spaces; "" when nothing is left. */
  key: string;
  /** The key in title case, for display. */
  display: string;
}

/** Processor and card-network prefixes, applied repeatedly from the start. */
const PREFIXES = [
  /^(SQ|TST|DD|IC|SP|PY|PP|BT|CKO|SQU)\s*\*\s*/,
  /^PAYPAL\s*\*\s*/,
  // Before the generic rule below, which would take "DEBIT" alone.
  /^(DEBIT|CHECK)\s*CARD\s+(PURCHASE\s+)?(\d{4}\s+)?/,
  /^(POS|ACH|DEBIT|CREDIT|VISA|MC)\s+(PURCHASE|DEBIT|CREDIT|WITHDRAWAL)?\s*/,
  /^PURCHASE\s+(AUTHORIZED\s+ON\s+\d{1,2}\/\d{1,2}\s+)?/,
  /^RECURRING\s+(PAYMENT\s+)?/,
];

const US_STATES = new Set(
  (
    "AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO " +
    "MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC"
  ).split(" "),
);

function titleCase(key: string): string {
  return key
    .toLowerCase()
    .split(" ")
    .map((word) => (word ? word[0]!.toUpperCase() + word.slice(1) : word))
    .join(" ");
}

export function normalizeMerchant(raw: string): NormalizedMerchant {
  let text = raw.normalize("NFKC").toUpperCase().trim();

  let changed = true;
  while (changed) {
    changed = false;
    for (const prefix of PREFIXES) {
      const next = text.replace(prefix, "");
      if (next !== text) {
        text = next;
        changed = true;
      }
    }
  }

  text = text
    // Reference codes after a star: AMZN MKTP US*2K4AB1C → AMZN MKTP US
    .replace(/\*\s*[A-Z0-9]*\d[A-Z0-9]*/g, " ")
    // Web suffixes
    .replace(/\.(COM|NET|ORG|CO)\b/g, " ")
    // Store numbers and masked card digits: #0412, X1234, ...1234
    .replace(/#\s*\d+/g, " ")
    .replace(/\b[X*]+\d+\b/g, " ")
    // Apostrophes join words: JOE'S → JOES
    .replace(/['’]/g, "")
    // Anything else that is not a letter, digit, or & becomes a space
    .replace(/[^A-Z0-9&]+/g, " ")
    // Digit runs, including dates and phone numbers
    .replace(/\b\d+\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  // A trailing state code ("... SEATTLE WA") when something precedes it.
  const words = text.split(" ").filter(Boolean);
  if (words.length > 2 && US_STATES.has(words[words.length - 1]!)) {
    words.pop();
  }
  const key = words.join(" ");
  return { key, display: titleCase(key) };
}
