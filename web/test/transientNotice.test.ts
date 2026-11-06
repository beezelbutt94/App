import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import TransientNotice from "../components/TransientNotice";

describe("dismissible transient notice", () => {
  it("does not reserve space when there is no transient action result", () => {
    expect(renderToStaticMarkup(createElement(TransientNotice, {
      message: null, onDismiss: () => undefined,
    }))).toBe("");
  });
  it("announces a successful action without a blocking dialog or focus trap", () => {
    const html = renderToStaticMarkup(createElement(TransientNotice, {
      message: "Филтрите са изчистени.", onDismiss: () => undefined,
    }));
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain('aria-label="Затвори известието"');
    expect(html).toContain("Филтрите са изчистени.");
    expect(html).not.toContain('role="alert"');
    expect(html).not.toContain('role="dialog"');
  });
});
