import { Fragment, createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { reactNodesFromWhatsAppBody } from "@/lib/whatsapp/format-body";

function renderBody(text: string): string {
  return renderToStaticMarkup(createElement(Fragment, null, reactNodesFromWhatsAppBody(text)));
}

describe("reactNodesFromWhatsAppBody", () => {
  it("renders bold asterisk markers", () => {
    const html = renderBody("Hello *Moiz*, welcome.");
    expect(html).toContain("<strong");
    expect(html).toContain("Moiz");
    expect(html).not.toContain("*Moiz*");
  });

  it("renders OTP code bold", () => {
    const html = renderBody("*482913* is your verification code.");
    expect(html).toMatch(/<strong[^>]*>482913<\/strong>/);
  });
});
