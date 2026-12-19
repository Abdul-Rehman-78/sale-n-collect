import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { DeliveryConfirmation } from "./delivery-confirmation";

function render(overrides: Partial<Parameters<typeof DeliveryConfirmation>[0]>) {
  const noop = async () => undefined;
  return renderToStaticMarkup(
    createElement(DeliveryConfirmation, {
      readOnly: false,
      mode: "check",
      autoSubmit: true,
      changeAllowed: true,
      savedInbox: "ops@acme.pk",
      inbox: "ops@acme.pk",
      inboxError: null,
      onInboxChange: () => undefined,
      onRequestInboxChange: () => undefined,
      onKeepCurrentInbox: () => undefined,
      code: "",
      onCodeChange: () => undefined,
      onConfirmCode: noop,
      onSendCode: noop,
      cooldown: 0,
      feedback: null,
      ...overrides,
    }),
  );
}

describe("DeliveryConfirmation markup", () => {
  it("renders the wrong-inbox link and no Confirm button for resend auto-submit in check mode", () => {
    const html = render({});
    expect(html).toContain(">Change<");
    expect(html).not.toContain(">Confirm code<");
    expect(html).toContain("Resend code");
  });

  it("renders the Confirm button for non-auto routes", () => {
    const html = render({ autoSubmit: false });
    expect(html).toContain("Confirm code");
  });

  it("hides the wrong-inbox link for custom mailbox sends", () => {
    const html = render({ changeAllowed: false });
    expect(html).not.toContain("Wrong inbox?");
  });

  it("shows the field, Keep current inbox and Send code in change mode", () => {
    const html = render({ mode: "change" });
    expect(html).toContain("Keep current inbox");
    expect(html).toContain(">Send code<");
    expect(html).not.toContain("Six-digit code");
  });

  it("shows no code copy in draft mode", () => {
    const html = render({ mode: "draft", savedInbox: "" });
    expect(html).not.toContain("Enter the six-digit code");
    expect(html).not.toContain("Six-digit code");
  });
  it("shows no sent-to line in check mode, and Change sits in the card header", () => {
    const html = render({});
    expect(html).not.toContain("Code sent to");
    expect(html).not.toContain("Mailbox sync check");
    expect(html).not.toContain("Enter the six-digit code from the test email");
    expect(html).not.toContain("Confirm delivery</h3>");
    expect(html).toContain(">Change<");
    const idle = render({ mode: "enterInbox", savedInbox: "" });
    expect(idle).not.toContain("Code sent to");
  });

  it("shows no status badge and no helper copy in enter mode", () => {
    const html = render({ mode: "enterInbox", savedInbox: "", inbox: "ops@acme.pk" });
    expect(html).toContain("Delivery confirmation");
    expect(html).not.toContain("Running");
    expect(html).not.toContain("Enter any inbox you can read");
  });

  it("sends the code to the From-email inbox with no field, and offers Back", () => {
    const html = render({
      mode: "enterInbox",
      savedInbox: "",
      inbox: "hi@moizdev.tech",
      inboxFromSender: true,
      onBack: () => undefined,
    });
    expect(html).toContain("Verify mailbox hi@moizdev.tech.");
    expect(html).not.toContain('id="email-delivery-inbox"');
    expect(html).toContain(">Send code<");
    expect(html).toContain(">Back<");
  });

  it("shows the inbox field in enter mode when there is no From-email default", () => {
    const html = render({ mode: "enterInbox", savedInbox: "", inbox: "", inboxFromSender: false });
    expect(html).toContain('id="email-delivery-inbox"');
    expect(html).not.toContain(">Back<");
  });

  it("shows the feedback line with role alert for a failed code", () => {
    const html = render({ feedback: { tone: "error", text: "Incorrect code. 4 attempts left." } });
    expect(html).toContain('role="alert"');
    expect(html).toContain("Incorrect code. 4 attempts left.");
  });
});
