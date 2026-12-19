import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  company: vi.fn(), connection: vi.fn(), resolve: vi.fn(), platformPhone: vi.fn(), platformWaba: vi.fn(), platformCreds: vi.fn(), clear: vi.fn(),
}));
vi.mock("@/lib/company-context", () => ({ resolveCompanyForTenant: state.company }));
vi.mock("@/lib/whatsapp/company-connection", () => ({ loadCompanyWhatsAppConnection: state.connection, resolveCompanyWhatsAppSendingAccountFromRow: state.resolve, lookupPlatformDisplayPhone: state.platformPhone }));
vi.mock("@/lib/whatsapp/meta-message-templates", () => ({ resolveWhatsAppBusinessAccountId: state.platformWaba, clearMetaMessageTemplateCache: state.clear }));
vi.mock("@/lib/whatsapp/platform-account", () => ({ WHATSAPP_GRAPH_API_BASE: "https://graph.facebook.com/v21.0", readPlatformWhatsAppCredentials: state.platformCreds }));

import { fetchMetaTemplatePages, loadWhatsAppTemplateSnapshot } from "./template-sync";
import { syncedTemplatePreview } from "./template-sync-preview";

describe("Meta template sync", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.company.mockImplementation(async (id: string) => id === "missing" ? null : { name: `Company ${id}` });
    state.connection.mockImplementation(async (id: string) => ({ accountSource: "own", wabaId: `waba-${id}`, phoneNumberId: `phone-${id}`, displayPhoneNumber: `number-${id}` }));
    state.resolve.mockImplementation((id: string) => ({ status: "ready", source: "own", accessToken: `token-${id}`, phoneNumberId: `phone-${id}`, wabaId: `waba-${id}`, tenantId: id }));
    state.platformPhone.mockResolvedValue("platform-number");
    state.platformWaba.mockResolvedValue("platform-waba");
    state.platformCreds.mockReturnValue({ accessToken: "platform-token", phoneNumberId: "platform-phone" });
  });

  it("retrieves every page and keeps language variants distinct", async () => {
    const request = vi.fn()
      .mockResolvedValueOnce(Response.json({ data: [{ id: "1", name: "hello", language: "en", status: "APPROVED" }], paging: { next: "https://example.invalid/ignored", cursors: { after: "next" } } }))
      .mockResolvedValueOnce(Response.json({ data: [{ id: "2", name: "hello", language: "ur", status: "PENDING" }] }));
    const result = await fetchMetaTemplatePages("waba", "token", request);
    expect(result.map(row => row.language)).toEqual(["en", "ur"]);
    expect(String(request.mock.calls[1][0])).toContain("after=next");
    expect(String(request.mock.calls[1][0])).toContain("graph.facebook.com");
  });

  it("rejects incomplete pagination instead of reporting templates missing", async () => {
    const request = vi.fn().mockResolvedValue(Response.json({ data: [], paging: { next: "next" } }));
    await expect(fetchMetaTemplatePages("waba", "token", request)).rejects.toThrow("incomplete pagination");
  });

  it("isolates account results, refreshes on demand, and never returns tokens", async () => {
    const request = vi.fn(async (url: URL | string, init?: RequestInit) => {
      expect((init?.headers as Record<string, string>)?.Authorization).toMatch(/^Bearer token-scope-/);
      return Response.json({ data: [{ id: String(url), name: "erp_welcome", language: "en", status: String(url).includes("scope-b") ? "REJECTED" : "APPROVED", components: [{ type: "BODY", text: String(url) }] }] });
    });
    vi.stubGlobal("fetch", request);
    const a = await loadWhatsAppTemplateSnapshot("scope-a", true);
    const b = await loadWhatsAppTemplateSnapshot("scope-b", true);
    expect(a.account.phone).toBe("number-scope-a");
    expect(b.account.companyName).toBe("Company scope-b");
    expect(a.templates[0].components[0].text).toContain("waba-scope-a");
    expect(b.templates[0].components[0].text).toContain("waba-scope-b");
    expect(a.approvals.wa_welcome?.state).toBe("approved");
    expect(b.approvals.wa_welcome?.state).toBe("rejected");
    expect(JSON.stringify(a)).not.toContain("token-scope-a");
    await loadWhatsAppTemplateSnapshot("scope-a");
    expect(request).toHaveBeenCalledTimes(2);
    await loadWhatsAppTemplateSnapshot("scope-a", true);
    expect(request).toHaveBeenCalledTimes(3);
    vi.unstubAllGlobals();
  });

  it("keeps platform and company definitions with the same name independent", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: URL | string) => {
      const platform = String(url).includes("platform-waba");
      return Response.json({ data: [{ id: platform ? "platform-id" : "company-id", name: "erp_document_pdf", language: "en", status: platform ? "APPROVED" : "PENDING", components: [{ type: "BODY", text: platform ? "Platform wording" : "Company wording" }] }] });
    }));
    const platform = await loadWhatsAppTemplateSnapshot("", true);
    const company = await loadWhatsAppTemplateSnapshot("same-name-company", true);
    expect(platform.approvals.wa_document_pdf?.state).toBe("approved");
    expect(company.approvals.wa_document_pdf?.state).toBe("pending");
    expect(platform.templates[0].components[0].text).toBe("Platform wording");
    expect(company.templates[0].components[0].text).toBe("Company wording");
    expect(platform.account.phone).toBe("platform-number");
    expect(company.account.phone).toBe("number-same-name-company");
    vi.unstubAllGlobals();
  });

  it("reports the approved language when another language is not approved", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ data: [
      { id: "en", name: "erp_document_pdf", language: "en", status: "PENDING", components: [] },
      { id: "ur", name: "erp_document_pdf", language: "ur", status: "APPROVED", components: [] },
    ] })));
    const result = await loadWhatsAppTemplateSnapshot("language-approval", true);
    expect(result.approvals.wa_document_pdf).toMatchObject({ state: "approved", language: "ur" });
    vi.unstubAllGlobals();
  });

  it("does not convert permission errors or missing credentials to not-found", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 403 })));
    const failed = await loadWhatsAppTemplateSnapshot("scope-failure", true);
    expect(failed.error).toContain("403");
    expect(failed.approvals).toEqual({});
    state.resolve.mockReturnValue({ status: "skipped", reason: "company_not_ready" });
    const missing = await loadWhatsAppTemplateSnapshot("scope-unready", true);
    expect(missing.error).toContain("not ready");
    expect(missing.approvals).toEqual({});
    vi.unstubAllGlobals();
  });

  it("maps the fiscalize review templates so their Meta approval is tracked", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ data: [
      { id: "req", name: "erp_fiscalize_review_requested", language: "en", status: "APPROVED", components: [] },
      { id: "dec", name: "erp_fiscalize_review_decided", language: "en", status: "APPROVED", components: [] },
    ] })));
    const platform = await loadWhatsAppTemplateSnapshot("", true);
    expect(platform.names.wa_fiscalize_review_requested).toBe("erp_fiscalize_review_requested");
    expect(platform.names.wa_fiscalize_review_decided).toBe("erp_fiscalize_review_decided");
    expect(platform.approvals.wa_fiscalize_review_requested?.state).toBe("approved");
    expect(platform.approvals.wa_fiscalize_review_decided?.state).toBe("approved");
    vi.unstubAllGlobals();
  });

  it("rejects unknown companies before using any connection", async () => {
    await expect(loadWhatsAppTemplateSnapshot("missing")).rejects.toThrow("Company not found");
    expect(state.connection).not.toHaveBeenCalled();
  });

  it("preserves Meta header, body, footer, placeholders and buttons", () => {
    const preview = syncedTemplatePreview({ id: "x", name: "other", language: "en", status: "APPROVED", components: [
      { type: "HEADER", format: "DOCUMENT" }, { type: "BODY", text: "Hello *{{name}}*" }, { type: "FOOTER", text: "Footer" },
      { type: "BUTTONS", buttons: [{ type: "QUICK_REPLY", text: "Yes" }, { type: "PHONE_NUMBER", text: "Call", phone_number: "+123" }] },
    ] }, "Company A");
    expect(preview).toMatchObject({ headerFormat: "DOCUMENT", bodyText: "Hello *{{name}}*", footerText: "Footer", businessName: "Company A", buttons: [{ kind: "quick_reply", label: "Yes" }, { kind: "phone", label: "Call" }] });
  });
});
