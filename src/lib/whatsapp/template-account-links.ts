import "server-only";

import { setPlatformSetting } from "@/lib/app-settings";
import { db } from "@/lib/db";
import { TEMPLATE_CATALOG, type TemplateId } from "@/lib/superadmin/template-catalog-list";
import { getSupabase } from "@/lib/supabase/server";
import { PLATFORM_SETTINGS_TENANT, runUnscoped } from "@/lib/tenant-scope";
import { loadCompanyWhatsAppConnection } from "@/lib/whatsapp/company-connection";
import { syncedTemplateForCatalogId } from "@/lib/whatsapp/template-preferred-account";
import { loadWhatsAppTemplateSnapshot } from "@/lib/whatsapp/template-sync";
import type { WhatsAppTemplateAccountLink, WhatsAppTemplateAccountLinks, WhatsAppTemplateAccountOption } from "@/lib/whatsapp/template-sync-types";

const KEY_PREFIX = "whatsapp_template_account_link_v";
const LEGACY_PREFIX = `${KEY_PREFIX}1:`;
const COMPANY_PREFIX = `${KEY_PREFIX}2:`;
const PLATFORM_ONLY = new Set<TemplateId>(["wa_signup_otp", "wa_password_reset_otp", "wa_password_changed"]);

function linkableTemplate(id: string): id is TemplateId {
  return TEMPLATE_CATALOG.some(item => item.id === id && item.channel === "whatsapp" && item.id.startsWith("wa_")) && !PLATFORM_ONLY.has(id as TemplateId);
}

/** List only company-owned ready numbers; credentials never leave the server. */
export async function listCompanyWhatsAppAccounts(): Promise<WhatsAppTemplateAccountOption[]> {
  const [companies, connections] = await Promise.all([
    runUnscoped(() => db.company.findMany({ select: "tenantId,name", orderBy: { name: "asc" } })),
    getSupabase().from("CompanyWhatsAppConnection").select("tenantId,accountSource,health,displayPhoneNumber,phoneNumberId,wabaId").eq("accountSource", "own").eq("health", "ready"),
  ]);
  if (connections.error) throw new Error("Could not load connected WhatsApp numbers.");
  const byTenant = new Map((connections.data ?? []).map(row => [row.tenantId, row]));
  return companies.flatMap(company => {
    const row = byTenant.get(company.tenantId);
    if (!row?.phoneNumberId || !row.wabaId) return [];
    return [{ tenantId: company.tenantId, companyName: company.name || company.tenantId, phone: row.displayPhoneNumber || "" }];
  });
}

/** A saved link is usable only while the same company still owns that connection. */
export async function listWhatsAppTemplateAccountLinks(): Promise<WhatsAppTemplateAccountLinks> {
  const rows = await runUnscoped(() => db.appSetting.findMany({ where: { tenantId: PLATFORM_SETTINGS_TENANT, key: { startsWith: KEY_PREFIX } }, select: "key,value" }));
  const accounts = await listCompanyWhatsAppAccounts();
  const accountsByTenant = new Map(accounts.map(account => [account.tenantId, account]));
  const verified = await Promise.all(rows.map(async row => {
    const isLegacy = row.key.startsWith(LEGACY_PREFIX);
    if (!isLegacy && !row.key.startsWith(COMPANY_PREFIX)) return null;
    const suffix = row.key.slice((isLegacy ? LEGACY_PREFIX : COMPANY_PREFIX).length);
    const separator = suffix.indexOf(":");
    const id = isLegacy ? suffix : suffix.slice(0, separator);
    if (!linkableTemplate(id) || (!isLegacy && separator < 1)) return null;
    let link: WhatsAppTemplateAccountLink;
    try {
      link = JSON.parse(row.value) as WhatsAppTemplateAccountLink;
      if (!link || typeof link !== "object" || typeof link.tenantId !== "string") return null;
    } catch { return null; }
    if (!isLegacy && suffix.slice(separator + 1) !== encodeURIComponent(link.tenantId)) return null;
    const account = accountsByTenant.get(link.tenantId);
    if (!account || !link.wabaId || !link.phoneNumberId || !link.templateName || !link.language) return null;
    const connection = await loadCompanyWhatsAppConnection(link.tenantId);
    if (!connection || connection.accountSource !== "own" || connection.health !== "ready" || connection.wabaId !== link.wabaId || connection.phoneNumberId !== link.phoneNumberId) return null;
    return { id, link: { ...link, companyName: account.companyName, phone: account.phone }, isLegacy };
  }));
  const result: WhatsAppTemplateAccountLinks = {};
  for (const item of verified.sort((a, b) => Number(a?.isLegacy ?? true) - Number(b?.isLegacy ?? true))) {
    if (!item) continue;
    const existing = result[item.id] ?? [];
    if (!existing.some(link => link.tenantId === item.link.tenantId)) result[item.id] = [...existing, item.link];
  }
  for (const links of Object.values(result)) links?.sort((a, b) => a.companyName.localeCompare(b.companyName));
  return result;
}

/** Verify Meta's account-specific definition before saving a preferred studio link. */
export async function linkWhatsAppTemplateAccount(templateId: string, tenantId: string): Promise<WhatsAppTemplateAccountLink> {
  if (!linkableTemplate(templateId)) throw new Error("This template cannot be linked to a company number.");
  const target = tenantId.trim();
  if (!target || target.length > 200) throw new Error("Choose a company WhatsApp number.");
  const snapshot = await loadWhatsAppTemplateSnapshot(target, true);
  if (snapshot.error) throw new Error(snapshot.error);
  if (snapshot.account.source !== "own" || !snapshot.account.wabaId || !snapshot.account.phoneNumberId || !snapshot.account.companyName) throw new Error("Choose a company with its own connected WhatsApp number.");
  const name = snapshot.names[templateId];
  const matches = snapshot.templates.filter(template => template.name === name);
  const template = name ? syncedTemplateForCatalogId(templateId, name, matches) ?? matches[0] : undefined;
  if (!name || !template) throw new Error("This template was not found in that company's Meta account.");
  const connection = await loadCompanyWhatsAppConnection(target);
  if (!connection || connection.accountSource !== "own" || connection.health !== "ready" || connection.wabaId !== snapshot.account.wabaId || connection.phoneNumberId !== snapshot.account.phoneNumberId) throw new Error("The company WhatsApp connection changed. Try again.");
  const link: WhatsAppTemplateAccountLink = { tenantId: target, companyName: snapshot.account.companyName, phone: snapshot.account.phone || "", wabaId: snapshot.account.wabaId, phoneNumberId: snapshot.account.phoneNumberId, templateName: name, language: template.language };
  await runUnscoped(() => setPlatformSetting(`${COMPANY_PREFIX}${templateId}:${encodeURIComponent(target)}`, JSON.stringify(link)));
  return link;
}
