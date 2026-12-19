/**
 * Static markup check for the delivery card when the code goes to the From email:
 * the copy must name that address, and a problem with it must be visible.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { EMAIL_CENTER_ORG_EN } from "@/lib/i18n/email-center-org-en";

import { DeliveryConfirmation } from "./delivery-confirmation";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => undefined, push: () => undefined }),
}));

const base = {
  readOnly: false,
  mode: "enterInbox" as const,
  autoSubmit: false,
  changeAllowed: true,
  savedInbox: "",
  inbox: "hi@moizdev.tech",
  inboxError: null as string | null,
  onInboxChange: () => undefined,
  onRequestInboxChange: () => undefined,
  onKeepCurrentInbox: () => undefined,
  code: "",
  onCodeChange: () => undefined,
  onConfirmCode: async () => undefined,
  onSendCode: async () => undefined,
  cooldown: 0,
  feedback: null,
  inboxFromSender: true,
};

function render(overrides: Partial<typeof base>) {
  return renderToStaticMarkup(createElement(DeliveryConfirmation, { ...base, ...overrides }));
}

describe("DeliveryConfirmation from-sender copy", () => {
  it("names the From email in the copy", () => {
    const html = render({});
    expect(html).toContain(EMAIL_CENTER_ORG_EN["emailOrg.delivery.willSendTo"].replace("{inbox}", "hi@moizdev.tech"));
    expect(html).toContain("hi@moizdev.tech");
    expect(html).not.toContain("Verify mailbox .");
  });

  it("shows an inbox problem where no field is visible", () => {
    const html = render({ inboxError: "Enter a valid email address." });
    expect(html).toContain("Enter a valid email address.");
  });
});
