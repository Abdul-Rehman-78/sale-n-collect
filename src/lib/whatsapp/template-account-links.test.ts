import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ snapshot: vi.fn(), connection: vi.fn(), save: vi.fn(), companies: vi.fn(), settings: vi.fn(), query: vi.fn() }));
vi.mock("@/lib/app-settings", () => ({ setPlatformSetting: state.save }));
vi.mock("@/lib/db", () => ({ db: { company: { findMany: state.companies }, appSetting: { findMany: state.settings } } }));
vi.mock("@/lib/tenant-scope", () => ({ PLATFORM_SETTINGS_TENANT: "platform", runUnscoped: (fn: () => unknown) => fn() }));
vi.mock("@/lib/supabase/server", () => ({ getSupabase: () => ({ from: () => ({ select: () => ({ eq: () => ({ eq: state.query }) }) }) }) }));
vi.mock("@/lib/whatsapp/company-connection", () => ({ loadCompanyWhatsAppConnection: state.connection }));
vi.mock("@/lib/whatsapp/template-sync", () => ({ loadWhatsAppTemplateSnapshot: state.snapshot }));

import { linkWhatsAppTemplateAccount, listCompanyWhatsAppAccounts, listWhatsAppTemplateAccountLinks } from "./template-account-links";

const account = { source: "own", companyName: "MAB", phone: "+92 303 9742521", wabaId: "waba-a", phoneNumberId: "phone-a" };
const connection = { accountSource: "own", health: "ready", wabaId: "waba-a", phoneNumberId: "phone-a" };
const match = { id: "meta-id", name: "erp_ai_handoff", language: "en", status: "APPROVED", components: [] };

describe("WhatsApp template account links", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.snapshot.mockResolvedValue({ account, names: { wa_ai_handoff: "erp_ai_handoff" }, templates: [match], error: null });
    state.connection.mockResolvedValue(connection);
    state.companies.mockResolvedValue([{ tenantId: "mab-tenant", name: "MAB" }]);
    state.query.mockResolvedValue({ data: [{ tenantId: "mab-tenant", phoneNumberId: "phone-a", wabaId: "waba-a", displayPhoneNumber: account.phone }], error: null });
    state.settings.mockResolvedValue([]);
  });

  it("lists company-owned ready numbers under their tenant IDs", async () => {
    expect(await listCompanyWhatsAppAccounts()).toEqual([{ tenantId: "mab-tenant", companyName: "MAB", phone: account.phone }]);
  });

  it("verifies Meta and records a link to the company's actual number", async () => {
    const link = await linkWhatsAppTemplateAccount("wa_ai_handoff", "mab-tenant");
    expect(state.snapshot).toHaveBeenCalledWith("mab-tenant", true);
    expect(link).toMatchObject({ tenantId: "mab-tenant", wabaId: "waba-a", phoneNumberId: "phone-a", templateName: "erp_ai_handoff", language: "en" });
    expect(state.save).toHaveBeenCalledWith("whatsapp_template_account_link_v2:wa_ai_handoff:mab-tenant", JSON.stringify(link));
  });

  it("keeps legacy and separately saved company links for the same template", async () => {
    const legacyLink = { tenantId: "mab-tenant", ...account, templateName: match.name, language: "en" };
    const secondLink = { tenantId: "other-tenant", companyName: "Other", phone: "+92 300 1234567", wabaId: "waba-b", phoneNumberId: "phone-b", templateName: match.name, language: "ur" };
    state.settings.mockResolvedValue([
      { key: "whatsapp_template_account_link_v1:wa_ai_handoff", value: JSON.stringify(legacyLink) },
      { key: "whatsapp_template_account_link_v2:wa_ai_handoff:other-tenant", value: JSON.stringify(secondLink) },
    ]);
    state.companies.mockResolvedValue([{ tenantId: "mab-tenant", name: "MAB" }, { tenantId: "other-tenant", name: "Other" }]);
    state.query.mockResolvedValue({ data: [
      { tenantId: "mab-tenant", phoneNumberId: "phone-a", wabaId: "waba-a", displayPhoneNumber: account.phone },
      { tenantId: "other-tenant", phoneNumberId: "phone-b", wabaId: "waba-b", displayPhoneNumber: secondLink.phone },
    ], error: null });
    state.connection.mockImplementation(async (tenant: string) => tenant === "mab-tenant" ? connection : { ...connection, wabaId: "waba-b", phoneNumberId: "phone-b" });
    expect((await listWhatsAppTemplateAccountLinks()).wa_ai_handoff).toEqual([
      expect.objectContaining({ tenantId: "mab-tenant", language: "en" }),
      expect.objectContaining({ tenantId: "other-tenant", language: "ur" }),
    ]);
  });

  it("prefers a newer company-specific link over the old single-company link", async () => {
    const link = { tenantId: "mab-tenant", ...account, templateName: match.name, language: "en" };
    state.settings.mockResolvedValue([
      { key: "whatsapp_template_account_link_v1:wa_ai_handoff", value: JSON.stringify(link) },
      { key: "whatsapp_template_account_link_v2:wa_ai_handoff:mab-tenant", value: JSON.stringify({ ...link, language: "ur" }) },
    ]);
    expect((await listWhatsAppTemplateAccountLinks()).wa_ai_handoff).toEqual([expect.objectContaining({ tenantId: "mab-tenant", language: "ur" })]);
  });

  it("does not link a template missing from the company's Meta account", async () => {
    state.snapshot.mockResolvedValue({ account, names: { wa_ai_handoff: "erp_ai_handoff" }, templates: [], error: null });
    await expect(linkWhatsAppTemplateAccount("wa_ai_handoff", "mab-tenant")).rejects.toThrow("not found");
    expect(state.save).not.toHaveBeenCalled();
  });

  it("rejects platform-only notices and a changed company connection", async () => {
    await expect(linkWhatsAppTemplateAccount("wa_signup_otp", "mab-tenant")).rejects.toThrow("cannot be linked");
    state.connection.mockResolvedValue({ ...connection, phoneNumberId: "other-number" });
    await expect(linkWhatsAppTemplateAccount("wa_ai_handoff", "mab-tenant")).rejects.toThrow("connection changed");
    expect(state.save).not.toHaveBeenCalled();
  });

  it("does not return a stored link after the company changes numbers", async () => {
    state.settings.mockResolvedValue([{ key: "whatsapp_template_account_link_v1:wa_ai_handoff", value: JSON.stringify({ tenantId: "mab-tenant", ...account, templateName: match.name, language: "en" }) }]);
    state.connection.mockResolvedValue({ ...connection, phoneNumberId: "new-number" });
    expect(await listWhatsAppTemplateAccountLinks()).toEqual({});
  });
});
