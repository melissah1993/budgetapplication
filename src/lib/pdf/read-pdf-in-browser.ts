/**
 * Loads pdf.js on demand in the browser and reads a chosen file's text.
 * pdf.js is fetched only when a PDF is chosen, from this site, and parses
 * in a worker this site serves (the content security policy allows
 * `worker-src 'self'` for it). The file is read into memory and never
 * uploaded or saved.
 */
import {
  readPdfText,
  type PdfJsLike,
  type PdfReadResult,
} from "./read-pdf-text";

let configured = false;

export async function readPdfInBrowser(file: File): Promise<PdfReadResult> {
  const pdfjs = await import("pdfjs-dist");
  if (!configured) {
    pdfjs.GlobalWorkerOptions.workerSrc = new URL(
      "pdfjs-dist/build/pdf.worker.min.mjs",
      import.meta.url,
    ).toString();
    configured = true;
  }
  const data = new Uint8Array(await file.arrayBuffer());
  return readPdfText(pdfjs as unknown as PdfJsLike, data);
}
