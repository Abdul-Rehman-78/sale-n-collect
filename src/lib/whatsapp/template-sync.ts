import "server-only";
import { createHash } from "node:crypto";
import { resolveCompanyForTenant } from "@/lib/company-context";
import { TEMPLATE_CATALOG, type MetaTemplateApproval, type TemplateId } from "@/lib/superadmin/template-catalog-list";
import { loadCompanyWhatsAppConnection, lookupPlatformDisplayPhone, resolveCompanyWhatsAppSendingAccountFromRow } from "@/lib/whatsapp/company-connection";
import { clearMetaMessageTemplateCache, resolveWhatsAppBusinessAccountId } from "@/lib/whatsapp/meta-message-templates";
import { readPlatformWhatsAppCredentials, WHATSAPP_GRAPH_API_BASE } from "@/lib/whatsapp/platform-account";
import { getWhatsAppTemplateName, type WhatsAppTemplateKind } from "@/lib/whatsapp/templates";
import type { SyncedMetaComponent, SyncedMetaTemplate, WhatsAppTemplateSnapshot } from "@/lib/whatsapp/template-sync-types";
import { syncedTemplateForCatalogId } from "@/lib/whatsapp/template-preferred-account";

const kinds: Partial<Record<TemplateId, WhatsAppTemplateKind>> = {
  wa_signup_otp: "signup_otp", wa_password_reset_otp: "password_reset_otp",
  wa_password_changed: "password_changed", wa_invite: "invite", wa_welcome: "welcome",
  wa_document_pdf: "document_pdf", wa_party_document: "party_document",
  wa_party_document_first_notice: "party_document_first_notice", wa_payment_thanks: "payment_thanks", wa_payment_thanks_partial: "payment_thanks_partial", wa_payment_thanks_ur: "payment_thanks", wa_payment_thanks_partial_ur: "payment_thanks_partial", wa_ai_handoff: "ai_handoff",
  wa_fiscalize_review_requested: "fiscalize_review_requested", wa_fiscalize_review_decided: "fiscalize_review_decided",
};
const cache = new Map<string, { at: number; templates: SyncedMetaTemplate[] }>();
const TTL = 10 * 60_000;

export function approvalForSyncedTemplate(template: SyncedMetaTemplate | undefined): MetaTemplateApproval {
  if (!template) return { state: "not_found" };
  const status = template.status.toUpperCase();
  const state = status === "APPROVED" ? "approved" : ["REJECTED", "FAILED", "PAUSED", "DISABLED"].includes(status) ? "rejected" : "pending";
  return { state, rawStatus: template.status, language: template.language };
}

/** Only publish a complete snapshot: an interrupted pagination is not evidence of absence. */
export async function fetchMetaTemplatePages(wabaId: string, token: string, fetchImpl: typeof fetch = fetch): Promise<SyncedMetaTemplate[]> {
  const rows: SyncedMetaTemplate[] = [];
  const cursors = new Set<string>();
  let after = "";
  for (let page = 0; page < 100; page++) {
    const url = new URL(`${WHATSAPP_GRAPH_API_BASE}/${encodeURIComponent(wabaId)}/message_templates`);
    url.searchParams.set("limit", "100");
    url.searchParams.set("fields", "id,name,language,status,components");
    if (after) url.searchParams.set("after", after);
    const response = await fetchImpl(url, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
    if (!response.ok) throw new Error(`Meta could not load templates (HTTP ${response.status}). Check the account permissions and try again.`);
    const data = await response.json() as { data?: SyncedMetaTemplate[]; paging?: { next?: string; cursors?: { after?: string } } };
    if (!Array.isArray(data.data)) throw new Error("Meta returned an incomplete template response.");
    for (const row of data.data) {
      if (!row?.name || !row.language) continue;
      const components: SyncedMetaComponent[] = Array.isArray(row.components) ? row.components.map((component) => ({
        type: String(component.type ?? ""), format: component.format, text: component.text,
        buttons: Array.isArray(component.buttons) ? component.buttons.map((button) => ({ type: String(button.type ?? ""), text: button.text, otp_type: button.otp_type, url: button.url, phone_number: button.phone_number })) : undefined,
      })) : [];
      rows.push({ id: String(row.id ?? `${row.name}:${row.language}`), name: row.name, language: row.language, status: row.status ?? "", components });
    }
    if (!data.paging?.next) return rows;
    const cursor = data.paging.cursors?.after;
    if (!cursor || cursors.has(cursor)) throw new Error("Meta returned incomplete pagination. Try syncing again.");
    cursors.add(cursor);
    after = cursor;
  }
  throw new Error("Meta returned too many pages. Sync was not completed.");
}

export async function loadWhatsAppTemplateSnapshot(tenantId: string, force = false): Promise<WhatsAppTemplateSnapshot> {
  const company = tenantId ? await resolveCompanyForTenant(tenantId) : null;
  if (tenantId && !company) throw new Error("Company not found.");
  const row = tenantId ? await loadCompanyWhatsAppConnection(tenantId) : null;
  const own = row?.accountSource === "own";
  const platformCredentials = readPlatformWhatsAppCredentials();
  const account = tenantId ? resolveCompanyWhatsAppSendingAccountFromRow(tenantId, row) : null;
  const wabaId = own ? row?.wabaId || null : await resolveWhatsAppBusinessAccountId();
  const phone = own ? row?.displayPhoneNumber || null : await lookupPlatformDisplayPhone();
  const token = own ? account?.status === "ready" ? account.accessToken : null : platformCredentials?.accessToken ?? null;
  const names: WhatsAppTemplateSnapshot["names"] = {};
  for (const item of TEMPLATE_CATALOG) {
    const kind = kinds[item.id];
    if (kind) names[item.id] = getWhatsAppTemplateName(kind);
  }
  const result: WhatsAppTemplateSnapshot = { account: { source: own ? "own" : "platform", companyName: company?.name ?? null, phone, wabaId, phoneNumberId: own ? row?.phoneNumberId || null : platformCredentials?.phoneNumberId || null }, templates: [], names, approvals: {}, syncedAt: null, error: null };
  if (!wabaId || !token) return { ...result, error: own ? "The company WhatsApp account is not ready or is missing its business account ID." : "The platform WhatsApp credentials or business account ID are missing." };
  const key = `${tenantId}:${wabaId}:${row?.phoneNumberId ?? platformCredentials?.phoneNumberId ?? ""}:${createHash("sha256").update(token).digest("hex")}`;
  try {
    let entry = force ? undefined : cache.get(key);
    if (!entry || Date.now() - entry.at > TTL) {
      const templates = await fetchMetaTemplatePages(wabaId, token);
      entry = { at: Date.now(), templates };
      cache.set(key, entry);
      while (cache.size > 100) cache.delete(cache.keys().next().value!);
      if (force) clearMetaMessageTemplateCache();
    }
    result.templates = entry.templates;
    result.syncedAt = new Date(entry.at).toISOString();
    for (const [id, name] of Object.entries(names) as Array<[TemplateId, string]>) {
      const candidates = entry.templates.filter((item) => item.name === name);
      const match = syncedTemplateForCatalogId(id, name, candidates);
      result.approvals[id] = approvalForSyncedTemplate(match);
    }
  } catch (error) {
    result.error = error instanceof Error ? error.message : "Could not sync templates from Meta.";
  }
  return result;
}
