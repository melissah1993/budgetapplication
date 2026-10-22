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

  it("links to Paychecks and Bills when neither was saved (ONB-17)", () => {
    const markup = renderToStaticMarkup(
      createElement(CompletionStep, {
        bucketCount: 2,
        goalCount: 1,
        monthlyTotal: 476,
        showPaychecksLink: true,
        showBillsLink: true,
        onEnter: () => {},
      }),
    );
    expect(markup).toContain('href="/paychecks"');
    expect(markup).toContain("Add your pay schedule on Paychecks");
    expect(markup).toContain('href="/bills"');
    expect(markup).toContain("Add your recurring bills on Bills");
  });

  it("links only to what setup did not save", () => {
    const billsOnly = renderToStaticMarkup(
      createElement(CompletionStep, {
        bucketCount: 1,
        goalCount: 0,
        monthlyTotal: 100,
        showPaychecksLink: false,
        showBillsLink: true,
        onEnter: () => {},
      }),
    );
    expect(billsOnly).not.toContain("Add your pay schedule on Paychecks");
    expect(billsOnly).toContain("Add your recurring bills on Bills");

    const neither = renderToStaticMarkup(
      createElement(CompletionStep, {
        bucketCount: 1,
        goalCount: 0,
        monthlyTotal: 100,
        onEnter: () => {},
      }),
    );
    expect(neither).not.toContain("Add your pay schedule on Paychecks");
    expect(neither).not.toContain("Add your recurring bills on Bills");
  });
});
