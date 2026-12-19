import { describe, expect, it, vi, beforeEach } from "vitest";

// Undo the suite-wide grant mock from src/test-utils/whatsapp-notice-grants-setup.ts for this file.
vi.unmock("@/lib/collections/whatsapp-billing/notice-grants");

const resolveTemplateGrants = vi.fn();
vi.mock("@/lib/templates/service", () => ({ resolveTemplateGrants: (...args: unknown[]) => resolveTemplateGrants(...args) }));

import { loadWhatsAppNoticeGrants } from "@/lib/collections/whatsapp-billing/notice-grants";
import { WHATSAPP_NOTICE_CATALOG_IDS, billingNoticeType, BILLING_AI_HANDOFF_NAME } from "@/lib/collections/whatsapp-billing/render";

describe("loadWhatsAppNoticeGrants", () => {
  beforeEach(() => resolveTemplateGrants.mockReset());

  it("maps each notice to its central catalog template grant", async () => {
    resolveTemplateGrants.mockResolvedValue({
      wa_party_document: true,
      wa_party_document_first_notice: false,
      wa_document_pdf: false,
      wa_ai_handoff: true,
    });
    const grants = await loadWhatsAppNoticeGrants("tenant-a");
    expect(resolveTemplateGrants).toHaveBeenCalledWith("tenant-a", Object.values(WHATSAPP_NOTICE_CATALOG_IDS));
    expect(grants).toMatchObject({
      "Document notice": true,
      "Friendly reminder": true,
      "Overdue notice": true,
      "First Notice": false,
      "Invoice PDF": false,
      [BILLING_AI_HANDOFF_NAME]: true,
    });
  });

  it("treats a missing catalog row as not granted", async () => {
    resolveTemplateGrants.mockResolvedValue({});
    const grants = await loadWhatsAppNoticeGrants("tenant-a");
    expect(Object.values(grants).every((value) => value === false)).toBe(true);
  });
});

describe("WHATSAPP_NOTICE_CATALOG_IDS", () => {
  it("covers every billing notice the Message templates tab lists", () => {
    for (const name of ["Friendly reminder", "Overdue notice", "First Notice", "Invoice PDF"]) {
      expect(billingNoticeType(name)).toBe(name);
      expect(WHATSAPP_NOTICE_CATALOG_IDS[name]).toBeTruthy();
    }
  });
});
