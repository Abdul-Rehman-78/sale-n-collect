import { describe, expect, it } from "vitest";
import {
  FREE_FORM_CONVERSION_MARGIN_MS,
  freeFormConversionAllowed,
  mergeSentPayload,
  renderFreeFormText,
  templateFreeFormConvertible,
  type InboxPayload,
  type TemplateComponent,
} from "./types";

const NOW = Date.parse("2026-11-06T12:00:00Z");
const DAY = 86400000;

describe("freeFormConversionAllowed", () => {
  it("is open well inside the 24h window", () => {
    expect(freeFormConversionAllowed(new Date(NOW - 60 * 60 * 1000).toISOString(), NOW)).toBe(true);
  });

  it("closes inside the safety margin before 24 hours", () => {
    const stamp = new Date(NOW - (DAY - FREE_FORM_CONVERSION_MARGIN_MS + 1000)).toISOString();
    expect(freeFormConversionAllowed(stamp, NOW)).toBe(false);
  });

  it("rejects missing or future inbound timestamps", () => {
    expect(freeFormConversionAllowed(null, NOW)).toBe(false);
    expect(freeFormConversionAllowed(new Date(NOW + 1).toISOString(), NOW)).toBe(false);
  });
});

describe("templateFreeFormConvertible", () => {
  const body: TemplateComponent = { type: "BODY", text: "Hello {{customer_name}}" };

  it("accepts text-only templates, including a text header", () => {
    expect(templateFreeFormConvertible([{ type: "HEADER", format: "TEXT", text: "Hi" }, body])).toBe(true);
    expect(templateFreeFormConvertible([body])).toBe(true);
  });

  it("rejects every non-text header, including location headers", () => {
    for (const format of ["IMAGE", "VIDEO", "DOCUMENT", "LOCATION"]) {
      expect(templateFreeFormConvertible([{ type: "HEADER", format }, body])).toBe(false);
    }
  });

  it("rejects templates with any button", () => {
    expect(
      templateFreeFormConvertible([body, { type: "BUTTONS", buttons: [{ type: "QUICK_REPLY", text: "Yes" }] }]),
    ).toBe(false);
  });
});

describe("renderFreeFormText", () => {
  it("fills placeholders and joins components with newlines", () => {
    const text = renderFreeFormText(
      [
        { type: "HEADER", format: "TEXT", text: "Receipt {{reference}}" },
        { type: "BODY", text: "Dear {{customer_name}}, paid *PKR {{payment_amount}}*." },
        { type: "FOOTER", text: "Team MAB" },
      ],
      (_type, key) => ({ reference: "INV-1", customer_name: "Acme", payment_amount: "50,000" })[key],
    );
    expect(text).toBe("Receipt INV-1\nDear Acme, paid *PKR 50,000*.\nTeam MAB");
  });

  it("uses the given separator for the preview's blank-line spacing", () => {
    expect(
      renderFreeFormText([{ type: "BODY", text: "One" }, { type: "FOOTER", text: "Two" }], () => undefined, "\n\n"),
    ).toBe("One\n\nTwo");
  });

  it("leaves unknown placeholders visible instead of dropping them", () => {
    expect(renderFreeFormText([{ type: "BODY", text: "Hi {{missing}}" }], () => undefined)).toBe("Hi {{missing}}");
  });
});

describe("mergeSentPayload", () => {
  const templatePayload: InboxPayload = {
    type: "template",
    text: "Dear Acme",
    template: { name: "erp_payment_thanks", language: "en", components: [] },
  };
  const textPayload: InboxPayload = { type: "text", text: "Dear Acme" };

  it("keeps the server payload when the optimistic payload has the same type", () => {
    expect(mergeSentPayload(textPayload, { type: "text", text: "Dear Acme" })).toEqual(textPayload);
  });

  it("uses the server's type and template when Meta received the message as a template", () => {
    const merged = mergeSentPayload(templatePayload, textPayload);
    expect(merged.type).toBe("template");
    expect(merged.template?.name).toBe("erp_payment_thanks");
  });

  it("returns the server payload unchanged when there is no optimistic payload", () => {
    expect(mergeSentPayload(templatePayload)).toEqual(templatePayload);
  });
});
