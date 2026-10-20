import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  PercentageInput,
  percentageText,
  readPercentage,
} from "@/components/ui/percentage-input";

const noop = () => {};

describe("PercentageInput text", () => {
  it("shows basis points and percent the same way", () => {
    expect(percentageText(450, "basisPoints")).toBe("4.50");
    expect(percentageText(4.5, "percent")).toBe("4.50");
    expect(percentageText(2_499, "basisPoints")).toBe("24.99");
    expect(percentageText(null, "percent")).toBe("");
  });

  it("reads typed text into the mode's unit", () => {
    expect(readPercentage("4.5", "basisPoints")).toBe(450);
    expect(readPercentage("4.50%", "basisPoints")).toBe(450);
    expect(readPercentage("4.5", "percent")).toBe(4.5);
    expect(readPercentage("", "percent")).toBeNull();
    expect(readPercentage("4.555", "basisPoints")).toBe("invalid");
  });

  it.each([0, 1, 450, 2_499, 10_000])(
    "%s basis points round-trips through its own text",
    (bp) => {
      expect(
        readPercentage(percentageText(bp, "basisPoints"), "basisPoints"),
      ).toBe(bp);
    },
  );

  it("renders the rate with a trailing %", () => {
    const html = renderToStaticMarkup(
      createElement(PercentageInput, {
        label: "APR",
        mode: "basisPoints",
        value: 2_499,
        onChange: noop,
        min: 0,
        max: 10_000,
      }),
    );
    expect(html).toContain("APR");
    expect(html).toContain('value="24.99"');
    expect(html).toContain("%");
    expect(html).not.toContain('aria-invalid="true"');
  });

  it("says when a rate is out of range", () => {
    const html = renderToStaticMarkup(
      createElement(PercentageInput, {
        label: "APR",
        mode: "basisPoints",
        value: 12_000,
        onChange: noop,
        min: 0,
        max: 10_000,
      }),
    );
    expect(html).toContain("Enter a rate from 0.00% to 100.00%.");
  });
});
