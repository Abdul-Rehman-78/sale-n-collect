import { catalogTemplateLanguage, type TemplateId } from "@/lib/superadmin/template-catalog-list";
import type { SyncedMetaTemplate, WhatsAppTemplateAccountLink, WhatsAppTemplateSnapshot } from "@/lib/whatsapp/template-sync-types";

/** Prefer approved wording, with English first when several languages are approved. */
export function preferredSyncedTemplate(items: SyncedMetaTemplate[], language?: string): SyncedMetaTemplate | undefined {
  if (language) {
    const wanted = language.toLowerCase();
    return preferredSyncedTemplate(items.filter(item => {
      const lang = item.language.toLowerCase();
      return lang === wanted || lang.startsWith(`${wanted}-`) || lang.startsWith(`${wanted}_`);
    }));
  }
  const approved = items.filter(item => item.status.toUpperCase() === "APPROVED");
  return approved.find(item => /^en(?:[-_]|$)/i.test(item.language)) ?? approved[0]
    ?? items.find(item => /^en(?:[-_]|$)/i.test(item.language)) ?? items[0];
}

/** The Meta template one catalog row stands for: its own language when it has one, else the preferred version. */
export function syncedTemplateForCatalogId(id: string, name: string, templates: SyncedMetaTemplate[]): SyncedMetaTemplate | undefined {
  return preferredSyncedTemplate(templates.filter(item => item.name === name), catalogTemplateLanguage(id));
}

/** Include company versions encountered in this session without saving a link. */
export function templateAccountVersions(templateId: TemplateId, links: WhatsAppTemplateAccountLink[], snapshots: Record<string, WhatsAppTemplateSnapshot>): WhatsAppTemplateAccountLink[] {
  const versions = new Map(links.map(link => [link.tenantId, link]));
  for (const [tenantId, snapshot] of Object.entries(snapshots)) {
    if (!tenantId || snapshot.error || snapshot.account.source !== "own" || !snapshot.account.wabaId || !snapshot.account.phoneNumberId || !snapshot.account.companyName) continue;
    const name = snapshot.names[templateId];
    const match = name ? syncedTemplateForCatalogId(templateId, name, snapshot.templates) : undefined;
    if (!name || !match || versions.has(tenantId)) continue;
    versions.set(tenantId, { tenantId, companyName: snapshot.account.companyName, phone: snapshot.account.phone || "", wabaId: snapshot.account.wabaId, phoneNumberId: snapshot.account.phoneNumberId, templateName: name, language: match.language });
  }
  return [...versions.values()].sort((a, b) => a.companyName.localeCompare(b.companyName));
}

/** Check the current account first, then the platform and verified linked accounts. */
export async function findApprovedTemplateAccount({ templateId, currentTenantId, links, loadSnapshot }: {
  templateId: TemplateId;
  currentTenantId: string;
  links: WhatsAppTemplateAccountLink[];
  loadSnapshot: (tenantId: string) => Promise<WhatsAppTemplateSnapshot>;
}): Promise<string | null> {
  const approved = (snapshot: WhatsAppTemplateSnapshot) => {
    const name = snapshot.names[templateId];
    return !snapshot.error && Boolean(name && snapshot.templates.some(item => item.name === name && item.status.toUpperCase() === "APPROVED" && (!catalogTemplateLanguage(templateId) || syncedTemplateForCatalogId(templateId, name, [item]))));
  };
  try {
    if (approved(await loadSnapshot(currentTenantId))) return currentTenantId;
  } catch { /* Another account may still have an approved version. */ }
  const candidates = [...new Set(["", ...links.map(link => link.tenantId)])].filter(tenantId => tenantId !== currentTenantId);
  const snapshots = await Promise.allSettled(candidates.map(tenantId => loadSnapshot(tenantId)));
  for (let index = 0; index < candidates.length; index++) {
    const result = snapshots[index];
    if (result.status !== "fulfilled" || result.value.error) continue;
    const snapshot = result.value;
    const tenantId = candidates[index];
    const link = links.find(item => item.tenantId === tenantId);
    if (tenantId && tenantId !== currentTenantId && (!link || snapshot.account.source !== "own" || snapshot.account.wabaId !== link.wabaId || snapshot.account.phoneNumberId !== link.phoneNumberId)) continue;
    if (approved(snapshot)) return tenantId;
  }
  return null;
}
