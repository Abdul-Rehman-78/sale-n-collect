import { describe, expect, it } from "vitest";
import { isWhatsAppInboxLiveUpdatesEnabled } from "./live-updates";

describe("isWhatsAppInboxLiveUpdatesEnabled", () => {
  it("is paused unless explicitly turned on", () => {
    expect(isWhatsAppInboxLiveUpdatesEnabled({})).toBe(false);
    expect(isWhatsAppInboxLiveUpdatesEnabled({ WHATSAPP_INBOX_LIVE_UPDATES: "" })).toBe(false);
    expect(isWhatsAppInboxLiveUpdatesEnabled({ WHATSAPP_INBOX_LIVE_UPDATES: "off" })).toBe(false);
    expect(isWhatsAppInboxLiveUpdatesEnabled({ WHATSAPP_INBOX_LIVE_UPDATES: "true" })).toBe(false);
  });

  it("resumes with 'on' in any case, ignoring whitespace", () => {
    expect(isWhatsAppInboxLiveUpdatesEnabled({ WHATSAPP_INBOX_LIVE_UPDATES: "on" })).toBe(true);
    expect(isWhatsAppInboxLiveUpdatesEnabled({ WHATSAPP_INBOX_LIVE_UPDATES: " ON " })).toBe(true);
  });
});
