import { describe, expect, it } from "vitest";
import { isNotOnWhatsAppFailure, isNotOnWhatsAppMessage } from "./delivery-failure";

describe("not on WhatsApp detection", () => {
  it("flags Meta error 131026 on a webhook status", () => {
    expect(isNotOnWhatsAppFailure([{ code: 131026, title: "Message undeliverable" }])).toBe(true);
  });

  it("ignores other failures and empty errors", () => {
    expect(isNotOnWhatsAppFailure([{ code: 131047 }])).toBe(false);
    expect(isNotOnWhatsAppFailure([])).toBe(false);
    expect(isNotOnWhatsAppFailure(undefined)).toBe(false);
  });

  it("flags a stored send failure that names code 131026", () => {
    expect(isNotOnWhatsAppMessage("Meta rejected the request (131026): Message undeliverable")).toBe(true);
    expect(isNotOnWhatsAppMessage("Meta rejected the request (131047)")).toBe(false);
    expect(isNotOnWhatsAppMessage("Phone 1310269 is invalid")).toBe(false);
    expect(isNotOnWhatsAppMessage(undefined)).toBe(false);
  });
});
