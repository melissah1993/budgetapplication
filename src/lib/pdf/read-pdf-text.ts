/**
 * The positioned text of a PDF, read with pdf.js. Generic and non-financial:
 * it returns runs of text and where they are drawn, and knows nothing about
 * statements.
 *
 * Runs in the browser — a statement never leaves the device
 * (privacy-architecture.md §3 "PDF") — with pdf.js passed in, so tests can
 * run it in Node. Only text is read: no fonts are installed, no scripts or
 * forms run, nothing is fetched, and nothing is logged.
 *
 * It never throws. Problems come back as a code with no text from the file.
 */

/** One run of text as the PDF draws it. `y` grows up the page (PDF space). */
export interface PdfTextItem {
  text: string;
  x: number;
  y: number;
  width: number;
}

export interface PdfPageText {
  items: PdfTextItem[];
}

export const PDF_MAX_BYTES = 10 * 1024 * 1024;
export const PDF_MAX_PAGES = 60;

export type PdfReadError = "password" | "unreadable" | "too_many_pages";

export type PdfReadResult =
  { ok: true; pages: PdfPageText[] } | { ok: false; error: PdfReadError };

/** The part of pdf.js this uses, so a test can pass a stand-in. */
export interface PdfJsLike {
  getDocument(source: {
    data: Uint8Array;
    disableFontFace: boolean;
    useSystemFonts: boolean;
    disableAutoFetch: boolean;
    disableStream: boolean;
    enableXfa: boolean;
    stopAtErrors: boolean;
    verbosity: number;
  }): {
    promise: Promise<{
      numPages: number;
      getPage(pageNumber: number): Promise<{
        getTextContent(): Promise<{ items: unknown[] }>;
        cleanup(): unknown;
      }>;
    }>;
    destroy(): Promise<void>;
  };
}

interface TextItemShape {
  str: string;
  transform: number[];
  width: number;
}

function isTextItem(item: unknown): item is TextItemShape {
  if (typeof item !== "object" || item === null) return false;
  const candidate = item as Partial<TextItemShape>;
  return (
    typeof candidate.str === "string" &&
    Array.isArray(candidate.transform) &&
    candidate.transform.length >= 6 &&
    typeof candidate.width === "number"
  );
}

/** Horizontal text only: a rotated watermark or margin note is not a row. */
function isHorizontal(transform: readonly number[]): boolean {
  return Math.abs(transform[1]!) < 1e-3 && Math.abs(transform[2]!) < 1e-3;
}

export async function readPdfText(
  pdfjs: PdfJsLike,
  data: Uint8Array,
): Promise<PdfReadResult> {
  const task = pdfjs.getDocument({
    data,
    disableFontFace: true,
    useSystemFonts: false,
    disableAutoFetch: true,
    disableStream: true,
    enableXfa: false,
    stopAtErrors: false,
    // Errors only, and pdf.js never prints a file's text at that level.
    verbosity: 0,
  });
  try {
    const document = await task.promise;
    if (document.numPages > PDF_MAX_PAGES) {
      return { ok: false, error: "too_many_pages" };
    }
    const pages: PdfPageText[] = [];
    for (let number = 1; number <= document.numPages; number += 1) {
      const page = await document.getPage(number);
      const content = await page.getTextContent();
      pages.push({
        items: content.items
          .filter(isTextItem)
          .filter((item) => item.str !== "" && isHorizontal(item.transform))
          .map((item) => ({
            text: item.str,
            x: item.transform[4]!,
            y: item.transform[5]!,
            width: item.width,
          })),
      });
      page.cleanup();
    }
    return { ok: true, pages };
  } catch (error) {
    const name =
      typeof error === "object" && error !== null && "name" in error
        ? (error as { name: unknown }).name
        : null;
    return {
      ok: false,
      error: name === "PasswordException" ? "password" : "unreadable",
    };
  } finally {
    await task.destroy().catch(() => undefined);
  }
}
