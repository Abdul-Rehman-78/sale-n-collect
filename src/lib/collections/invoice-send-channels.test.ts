import { describe, expect, it } from "vitest";
import { rejectCollectionWhatsAppChannel, WHATSAPP_REMINDER_CHANNEL_MESSAGE } from "./invoice-send-channels";

describe("collection invoice send channels", () => {
  it("rejects a WhatsApp channel so the invoice PDF is not sent from the ledger", () => {
    expect(rejectCollectionWhatsAppChannel(["whatsapp"])).toBe(WHATSAPP_REMINDER_CHANNEL_MESSAGE);
    expect(rejectCollectionWhatsAppChannel(["email", "whatsapp"])).toBe(WHATSAPP_REMINDER_CHANNEL_MESSAGE);
    expect(rejectCollectionWhatsAppChannel(["email"])).toBeNull();
  });
});
