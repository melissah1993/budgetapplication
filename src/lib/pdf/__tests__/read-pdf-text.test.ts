import { describe, expect, it } from "vitest";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { PDF_MAX_PAGES, readPdfText, type PdfJsLike } from "../read-pdf-text";
import { syntheticPdf } from "./synthetic-pdf";

const realPdfJs = pdfjs as unknown as PdfJsLike;

function stub(
  outcome: { pages: number } | { reject: unknown },
  destroyed: { count: number } = { count: 0 },
): PdfJsLike {
  return {
    getDocument: () => ({
      promise:
        "reject" in outcome
          ? Promise.reject(outcome.reject)
          : Promise.resolve({
              numPages: outcome.pages,
              getPage: async () => ({
                getTextContent: async () => ({ items: [] }),
                cleanup: () => undefined,
              }),
            }),
      destroy: async () => {
        destroyed.count += 1;
      },
    }),
  };
}

describe("readPdfText", () => {
  it("returns each run of text with where it is drawn, page by page", async () => {
    const data = syntheticPdf([
      [
        { text: "Synthetic Bank", x: 72, y: 720 },
        { text: "10/02", x: 72, y: 600 },
        { text: "CORNER BAKERY", x: 120, y: 600 },
      ],
      [{ text: "Page two", x: 72, y: 700 }],
    ]);
    const result = await readPdfText(realPdfJs, data);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.pages).toHaveLength(2);
    const bakery = result.pages[0]!.items.find(
      (i) => i.text === "CORNER BAKERY",
    );
    expect(bakery).toMatchObject({ x: 120, y: 600 });
    expect(bakery!.width).toBeGreaterThan(50);
    expect(result.pages[1]!.items.map((i) => i.text)).toEqual(["Page two"]);
  });

  it("reports a password-protected file without its contents", async () => {
    const destroyed = { count: 0 };
    const error = Object.assign(new Error("No password given"), {
      name: "PasswordException",
    });
    expect(
      await readPdfText(stub({ reject: error }, destroyed), new Uint8Array()),
    ).toEqual({
      ok: false,
      error: "password",
    });
    expect(destroyed.count).toBe(1);
  });

  it("reports a file that is not a PDF as unreadable", async () => {
    const data = new TextEncoder().encode("Date,Description,Amount\n");
    expect(await readPdfText(realPdfJs, data)).toEqual({
      ok: false,
      error: "unreadable",
    });
  });

  it("refuses a document with too many pages before reading any", async () => {
    const destroyed = { count: 0 };
    expect(
      await readPdfText(
        stub({ pages: PDF_MAX_PAGES + 1 }, destroyed),
        new Uint8Array(),
      ),
    ).toEqual({ ok: false, error: "too_many_pages" });
    expect(destroyed.count).toBe(1);
  });
});
