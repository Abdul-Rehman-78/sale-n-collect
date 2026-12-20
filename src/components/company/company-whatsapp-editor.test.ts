import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { COMPANY_WHATSAPP_LABELS_EN } from "@/lib/whatsapp/company-whatsapp-copy";
import type { CompanyWhatsAppView } from "@/lib/whatsapp/company-connection-rules";
import { CompanyWhatsAppEditor, healthLabel, healthTone } from "./company-whatsapp-editor";

function makeView(overrides: Partial<CompanyWhatsAppView> = {}): CompanyWhatsAppView {
  return {
    canEdit: true,
    managementMode: "admin_managed",
    accountSource: "platform",
    wabaId: "",
    phoneNumberId: "",
    displayPhoneNumber: "",
    hasCredentials: false,
    health: "unknown",
    failureCode: "",
    failureMessage: "",
    lastVerifiedAt: "",
    updatedAt: "",
    platformDisplayPhoneNumber: "+92 335 4780345",
    ...overrides,
  };
}

describe("CompanyWhatsAppEditor helpers", () => {
  it("maps health states to labels and tones", () => {
    expect(healthLabel("ready", COMPANY_WHATSAPP_LABELS_EN)).toBe("Ready");
    expect(healthLabel("failing", COMPANY_WHATSAPP_LABELS_EN)).toBe("Needs attention");
    expect(healthLabel("unknown", COMPANY_WHATSAPP_LABELS_EN)).toBe("Not tested");

    expect(healthTone("ready")).toBe("lime");
    expect(healthTone("failing")).toBe("danger");
    expect(healthTone("unknown")).toBe("field");
  });

  it("renders the superadmin glance tiles, selectable account cards, and ownership switcher", () => {
    const html = renderToString(
      createElement(CompanyWhatsAppEditor, {
        tenantId: "tenant-1",
        initial: makeView(),
        labels: COMPANY_WHATSAPP_LABELS_EN,
        showOwnerSwitch: true,
      }),
    );

    expect(html).toContain("+92 335 4780345");
    expect(html).toContain("Not tested");
    expect(html).toContain("Amekit Sales and Collect WhatsApp");
    expect(html).toContain("This company&#x27;s Meta account");
    expect(html).toContain("Who can edit");
    expect(html).toContain("Company admin");
    expect(html).toContain("Superadmin");
    expect(html).toContain("Connection details");
    expect(html).toContain("Test connection");
    expect(html).not.toContain("Remove saved account");
  });

  it("renders Meta credential fields and the remove card when credentials are saved on own account", () => {
    const html = renderToString(
      createElement(CompanyWhatsAppEditor, {
        tenantId: "tenant-1",
        initial: makeView({
          accountSource: "own",
          hasCredentials: true,
          health: "ready",
          wabaId: "123456789",
          phoneNumberId: "987654321",
          displayPhoneNumber: "+923001234567",
        }),
        labels: COMPANY_WHATSAPP_LABELS_EN,
        showOwnerSwitch: true,
      }),
    );

    expect(html).toContain("Meta account credentials");
    expect(html).toContain("Token saved");
    expect(html).toContain("Required Meta templates");
    expect(html).toContain("jadeedx_invite");
    expect(html).toContain("Remove saved account");
  });
});
