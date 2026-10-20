import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Money } from "@/components/ui/money";

describe("Money", () => {
  const render = (props: Parameters<typeof Money>[0]) =>
    renderToStaticMarkup(createElement(Money, props));

  it("shows a grouped amount", () => {
    expect(render({ cents: 123_456n })).toContain("$1,234.56");
    expect(render({ cents: 200_000n, trimWholeDollars: true })).toContain(
      "$2,000<",
    );
  });

  it("signs a direction visually and says it in words to a screen reader", () => {
    const html = render({ cents: 200_000n, direction: "in" });
    expect(html).toContain("Money in $2,000.00");
    expect(html).toContain('<span aria-hidden="true">+$2,000.00</span>');

    const out = render({ cents: 12_000n, direction: "out" });
    expect(out).toContain("Money out $120.00");
    expect(out).toContain("−$120.00");
  });
});
