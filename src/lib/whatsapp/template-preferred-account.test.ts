import { describe, expect, it, vi } from "vitest";
import { findApprovedTemplateAccount, preferredSyncedTemplate, templateAccountVersions } from "./template-preferred-account";
import type { SyncedMetaTemplate, WhatsAppTemplateSnapshot } from "./template-sync-types";

const template = (status: string, language = "en"): SyncedMetaTemplate => ({ id: language, name: "erp_ai_handoff", language, status, components: [] });
const snapshot = (tenant: string, templates: SyncedMetaTemplate[], error: string | null = null): WhatsAppTemplateSnapshot => ({
  account: { source: tenant ? "own" : "platform", companyName: tenant || null, phone: null, wabaId: tenant ? `waba-${tenant}` : "platform", phoneNumberId: tenant ? `phone-${tenant}` : "platform-phone" },
  templates, names: { wa_ai_handoff: "erp_ai_handoff" }, approvals: {}, syncedAt: null, error,
});
const link = { tenantId: "mab", companyName: "MAB", phone: "+123", wabaId: "waba-mab", phoneNumberId: "phone-mab", templateName: "erp_ai_handoff", language: "en" };

describe("approved WhatsApp account selection", () => {
  it("keeps a discovered company version available after switching to the platform", () => {
    const observed = { mab: snapshot("mab", [template("APPROVED")]) };
    const versions = templateAccountVersions("wa_ai_handoff", [], observed);
    expect(versions).toEqual([expect.objectContaining({ tenantId: "mab", templateName: "erp_ai_handoff" })]);
    expect(templateAccountVersions("wa_ai_handoff", [link], observed)).toEqual([link]);
  });

  it("does not suggest a company from a failed sync or a different template", () => {
    expect(templateAccountVersions("wa_ai_handoff", [], { mab: snapshot("mab", [template("APPROVED")], "Meta error") })).toEqual([]);
    expect(templateAccountVersions("wa_welcome", [], { mab: snapshot("mab", [template("APPROVED")]) })).toEqual([]);
    expect(templateAccountVersions("wa_ai_handoff", [], { mab: snapshot("mab", []) })).toEqual([]);
  });

  it("keeps the current account when it has an approved language", async () => {
    const loadSnapshot = vi.fn(async (tenant: string) => snapshot(tenant, [template("PENDING"), template("APPROVED", "ur")]));
    expect(await findApprovedTemplateAccount({ templateId: "wa_ai_handoff", currentTenantId: "mab", links: [link], loadSnapshot })).toBe("mab");
    expect(loadSnapshot).toHaveBeenCalledTimes(1);
  });

  it("opens a linked company when the platform copy is not approved", async () => {
    const loadSnapshot = vi.fn(async (tenant: string) => snapshot(tenant, [template(tenant ? "APPROVED" : "REJECTED")]));
    expect(await findApprovedTemplateAccount({ templateId: "wa_ai_handoff", currentTenantId: "", links: [link], loadSnapshot })).toBe("mab");
  });

  it("prefers the platform over another linked company when both are approved", async () => {
    const loadSnapshot = vi.fn(async (tenant: string) => snapshot(tenant, [template(tenant === "current" ? "PENDING" : "APPROVED")]));
    expect(await findApprovedTemplateAccount({ templateId: "wa_ai_handoff", currentTenantId: "current", links: [link], loadSnapshot })).toBe("");
  });

  it("ignores errors and links whose connected number has changed", async () => {
    const loadSnapshot = vi.fn(async (tenant: string) => tenant === "mab" ? { ...snapshot(tenant, [template("APPROVED")]), account: { ...snapshot(tenant, []).account, phoneNumberId: "changed" } } : snapshot(tenant, [], "Permission denied"));
    expect(await findApprovedTemplateAccount({ templateId: "wa_ai_handoff", currentTenantId: "", links: [link], loadSnapshot })).toBeNull();
  });

  it("shows an approved language before an unapproved English version", () => {
    expect(preferredSyncedTemplate([template("PENDING"), template("APPROVED", "ur")])?.language).toBe("ur");
    expect(preferredSyncedTemplate([template("APPROVED", "ur"), template("APPROVED", "en_US")])?.language).toBe("en_US");
  });
});
