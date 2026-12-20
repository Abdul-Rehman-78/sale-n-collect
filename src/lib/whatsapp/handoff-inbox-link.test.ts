import { describe, expect, it } from "vitest";
import { buildAiHandoffPayload, whatsappInboxConversationLink } from "./templates";

const conversationId = "f2b1b7ba-5ee1-41fe-80a9-c14dc2f9660d";

describe("erp_ai_handoff inbox button", () => {
  it("builds the conversation deep link", () => {
    expect(whatsappInboxConversationLink(conversationId)).toBe(
      `https://erp.salesandcollect.com/whatsapp/inbox?conversation=${conversationId}`,
    );
  });

  it("sends the conversation id as the URL button suffix", () => {
    const payload = buildAiHandoffPayload({
      to: "923001234567",
      templateName: "erp_ai_handoff",
      contactName: "Team",
      customerName: "Moiz khan",
      reason: "Asking service",
      conversationId,
    });
    const button = payload.template.components.find((c) => c.type === "button") as
      | { sub_type: string; index: string; parameters: Array<{ type: string; text: string }> }
      | undefined;
    expect(button).toBeDefined();
    expect(button?.sub_type).toBe("url");
    expect(button?.index).toBe("0");
    expect(button?.parameters).toEqual([{ type: "text", text: conversationId }]);
  });

  it("omits the button when no conversation is given (older callers)", () => {
    const payload = buildAiHandoffPayload({
      to: "923001234567",
      templateName: "erp_ai_handoff",
      contactName: "Team",
      customerName: "Moiz khan",
      reason: "Asking service",
    });
    expect(payload.template.components.some((c) => c.type === "button")).toBe(false);
  });
});
