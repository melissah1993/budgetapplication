/**
 * Writes a minimal PDF with text at given positions, for tests: synthetic
 * statements only, never a real one. Helvetica, ASCII text, one content
 * stream per page, US Letter pages.
 */

export interface SyntheticText {
  text: string;
  x: number;
  /** From the bottom of the page, as PDF draws it. */
  y: number;
  size?: number;
}

// Helvetica advance widths (per 1000 units) for the characters amounts use;
// other characters are close enough at 556.
const WIDTHS: Record<string, number> = {
  ".": 278,
  ",": 278,
  "-": 333,
  $: 556,
  "(": 333,
  ")": 333,
  C: 722,
  R: 722,
};

/** 10-point text whose right edge is at `rightEdge`, as statements print amounts. */
export function rightAligned(
  text: string,
  rightEdge: number,
  y: number,
): SyntheticText {
  const width = [...text].reduce((sum, c) => sum + (WIDTHS[c] ?? 556), 0) / 100;
  return { text, x: Math.round((rightEdge - width) * 100) / 100, y };
}

function escapeText(text: string): string {
  return text.replace(/[\\()]/g, (char) => `\\${char}`);
}

export function syntheticPdf(pages: readonly SyntheticText[][]): Uint8Array {
  const objects: string[] = [];
  const add = (body: string) => {
    objects.push(body);
    return objects.length;
  };

  const catalog = add("");
  const pageTree = add("");
  const font = add(
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
  );
  const pageIds = pages.map((texts) => {
    const stream = texts
      .map(
        (t) =>
          `BT /F1 ${t.size ?? 10} Tf 1 0 0 1 ${t.x} ${t.y} Tm (${escapeText(t.text)}) Tj ET`,
      )
      .join("\n");
    const content = add(
      `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    );
    return add(
      `<< /Type /Page /Parent ${pageTree} 0 R /MediaBox [0 0 612 792] ` +
        `/Resources << /Font << /F1 ${font} 0 R >> >> /Contents ${content} 0 R >>`,
    );
  });
  objects[catalog - 1] = `<< /Type /Catalog /Pages ${pageTree} 0 R >>`;
  objects[pageTree - 1] =
    `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`;

  let output = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((body, index) => {
    offsets.push(output.length);
    output += `${index + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = output.length;
  output += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) {
    output += `${String(offset).padStart(10, "0")} 00000 n \n`;
  }
  output += `trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(output);
}
