import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CompletionStep } from "@/components/setup/completion-step";

function html(payScheduleFailed = false) {
  return renderToStaticMarkup(
    createElement(CompletionStep, {
      bucketCount: 2,
      goalCount: 1,
      monthlyTotal: 476,
      payScheduleFailed,
      onEnter: () => {},
    }),
  );
}

describe("CompletionStep", () => {
  it("says the plan is ready", () => {
    const markup = html();
    expect(markup).toContain("Setup complete");
    expect(markup).not.toContain("Add your pay schedule on");
  });

  it("sends the user to Paychecks when the pay schedule did not save", () => {
    const markup = html(true);
    expect(markup).toContain("Your plan is saved. Add your pay schedule on");
    expect(markup).toContain('href="/paychecks"');
    expect(markup).toContain("Setup complete");
  });
});
