import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  CurrencyInput,
  currencyText,
  readCurrency,
} from "@/components/ui/currency-input";

const noop = () => {};

describe("CurrencyInput text", () => {
  it("shows cents grouped, and whole dollars without .00", () => {
    expect(currencyText(123_456n, "cents")).toBe("1,234.56");
    expect(currencyText(200_000n, "cents")).toBe("2,000.00");
    expect(currencyText(2000, "dollars")).toBe("2,000");
    expect(currencyText(1234.5, "dollars")).toBe("1,234.50");
    expect(currencyText(null, "cents")).toBe("");
  });

  it("reads typed text in either mode, exactly", () => {
    expect(readCurrency("1,234.56", "cents", false)).toBe(123_456n);
    expect(readCurrency("$1234.56", "cents", false)).toBe(123_456n);
    expect(readCurrency("1,234.56", "dollars", false)).toBe(1234.56);
    expect(readCurrency("0.1", "dollars", false)).toBe(0.1);
    expect(readCurrency("   ", "cents", false)).toBeNull();
  });

  it("refuses what it can't read, and a minus sign unless allowed", () => {
    expect(readCurrency("12.345", "cents", false)).toBe("invalid");
    expect(readCurrency("1,23", "cents", false)).toBe("invalid");
    expect(readCurrency("-50", "cents", false)).toBe("invalid");
    expect(readCurrency("-50", "cents", true)).toBe(-5_000n);
  });

  it.each([0n, 7n, 123_456n, 100_000_000n, -2_500n])(
    "%s cents round-trips through its own text",
    (cents) => {
      expect(readCurrency(currencyText(cents, "cents"), "cents", true)).toBe(
        cents,
      );
    },
  );

  it("renders a labelled field with the grouped amount and a $ prefix", () => {
    const html = renderToStaticMarkup(
      createElement(CurrencyInput<"cents">, {
        label: "Monthly rent",
        mode: "cents",
        value: 165_000n,
        onChange: noop,
        caption: "What you pay each month",
      }),
    );
    expect(html).toContain("Monthly rent");
    expect(html).toContain('value="1,650.00"');
    expect(html).toContain('inputMode="decimal"');
    expect(html).toContain("$");
    expect(html).toContain("What you pay each month");
  });

  it("shows an outside error in place of the caption", () => {
    const html = renderToStaticMarkup(
      createElement(CurrencyInput<"dollars">, {
        label: "Amount",
        mode: "dollars",
        value: 80,
        onChange: noop,
        caption: "Hidden while there's an error",
        validationMessage: "Enter an amount above zero.",
      }),
    );
    expect(html).toContain('value="80"');
    expect(html).toContain("Enter an amount above zero.");
    expect(html).not.toContain("Hidden while there");
    expect(html).toContain('aria-invalid="true"');
  });
});
