import { describe, expect, it } from "vitest";
import {
  importListItems,
  importSavedMessage,
} from "@/features/imports/import-list";

// Synthetic ids and dates only.
const CHECKING = "3f2b8c1e-9a4d-4e6f-8b2a-1c0d9e8f7a61";
const GONE = "3f2b8c1e-9a4d-4e6f-8b2a-1c0d9e8f7a69";

describe("importListItems", () => {
  it("names each account by its last four digits and says when the import was saved", () => {
    const [item] = importListItems(
      [
        {
          id: "i1",
          label: "Statements imported during setup, 2026-10-18",
          purpose: "onboarding",
          coverage: [
            {
              accountId: CHECKING,
              start: "2026-07-01",
              end: "2026-09-30",
              rows: 20,
            },
            {
              accountId: GONE,
              start: "2026-07-01",
              end: "2026-09-30",
              rows: 1,
            },
          ],
          rowCount: 21,
          // 03:00 UTC on Oct 19 is still Oct 18 in New York.
          createdAt: "2026-10-19T03:00:00Z",
        },
      ],
      [{ id: CHECKING, name: "Everyday checking", masked: "•••• 1234" }],
      "America/New_York",
    );
    expect(item).toEqual({
      id: "i1",
      label: "Statements imported during setup, 2026-10-18",
      purposeLabel: "During setup",
      savedOn: "Oct 18, 2026",
      rowCount: 21,
      rowCountLabel: "21 transactions",
      accounts: [
        {
          key: `${CHECKING}-0`,
          name: "Everyday checking (•••• 1234)",
          period: "Jul 1, 2026 – Sep 30, 2026",
        },
        {
          key: `${GONE}-1`,
          name: "A closed account",
          period: "Jul 1, 2026 – Sep 30, 2026",
        },
      ],
    });
  });
});

describe("importSavedMessage", () => {
  it("says what was added and what was already there", () => {
    expect(importSavedMessage(12, 0)).toBe("Added 12 transactions.");
    expect(importSavedMessage(1, 1)).toBe(
      "Added 1 transaction. 1 was already saved and skipped.",
    );
    expect(importSavedMessage(0, 30)).toBe(
      "Added 0 transactions. 30 were already saved and skipped.",
    );
  });
});
