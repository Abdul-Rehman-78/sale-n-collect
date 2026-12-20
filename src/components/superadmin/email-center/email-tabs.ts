/**
 * URL state for the superadmin Email page and the company Email tab. PURE.
 *
 * Page tabs: ?tab=platform|organizations|templates|requests (platform is the default).
 * Organization detail: ?tab=organizations&org=<tenantId>&section=overview|limits|access.
 * Company Email tab: ?tab=email&section=overview|limits|access on the company page.
 */

export const PLATFORM_EMAIL_TABS = ["platform", "organizations", "templates", "requests"] as const;
export type PlatformEmailTab = (typeof PLATFORM_EMAIL_TABS)[number];

/** Tabs that existed before the restyle. Their links land on the Platform tab. */
const LEGACY_TAB: Record<string, PlatformEmailTab> = {
  overview: "platform",
  sending: "platform",
  receiving: "platform",
  quota: "platform",
};

export function parsePlatformEmailTab(value: string | null | undefined): PlatformEmailTab {
  const normalized = typeof value === "string" ? value.trim().toLowerCase() : "";
  if ((PLATFORM_EMAIL_TABS as readonly string[]).includes(normalized)) return normalized as PlatformEmailTab;
  return LEGACY_TAB[normalized] ?? "platform";
}

export const ORG_EMAIL_SECTIONS = ["overview", "limits", "access"] as const;
export type OrgEmailSection = (typeof ORG_EMAIL_SECTIONS)[number];

export function parseOrgEmailSection(value: string | null | undefined): OrgEmailSection {
  const normalized = typeof value === "string" ? value.trim().toLowerCase() : "";
  return (ORG_EMAIL_SECTIONS as readonly string[]).includes(normalized) ? (normalized as OrgEmailSection) : "overview";
}

/** The company Email tab uses the same sections as the organization detail. */
export const COMPANY_EMAIL_SECTIONS = ORG_EMAIL_SECTIONS;
export type CompanyEmailSection = OrgEmailSection;
export const parseCompanyEmailSection = parseOrgEmailSection;

/** Organization id from a query value. Blank or missing reads as no organization. */
export function parseOrgParam(value: string | null | undefined): string | null {
  const trimmed = typeof value === "string" ? value.trim() : "";
  return trimmed.length > 0 ? trimmed : null;
}

const EMAIL_PAGE = "/superadmin/settings/email";

/** Email page URL for a tab. Organization and section apply to the Organizations tab. */
export function platformEmailHref(
  tab: PlatformEmailTab,
  options: { org?: string | null; section?: OrgEmailSection } = {},
): string {
  const params = new URLSearchParams();
  if (tab !== "platform") params.set("tab", tab);
  if (tab === "organizations" && options.org) params.set("org", options.org);
  if (tab === "organizations" && options.section && options.section !== "overview") {
    params.set("section", options.section);
  }
  const query = params.toString();
  return query ? `${EMAIL_PAGE}?${query}` : EMAIL_PAGE;
}

/** Company Email tab URL. The section sits on the same tab. */
export function companyEmailHref(tenantId: string, section: OrgEmailSection = "overview"): string {
  const base = `/superadmin/companies/${encodeURIComponent(tenantId)}?tab=email`;
  return section === "overview" ? base : `${base}&section=${section}`;
}

/** Code-owned message templates an organization can be granted (CID email and WhatsApp document). */
export const TEMPLATE_PREVIEW_IDS = ["document-followup", "document-followup-isp", "document-whatsapp"] as const;
export type TemplatePreviewId = (typeof TEMPLATE_PREVIEW_IDS)[number];

export function parseTemplatePreviewId(value: string | null | undefined): TemplatePreviewId {
  const normalized = typeof value === "string" ? value.trim().toLowerCase() : "";
  return (TEMPLATE_PREVIEW_IDS as readonly string[]).includes(normalized)
    ? (normalized as TemplatePreviewId)
    : "document-followup";
}

/**
 * Preview shown when the URL names no template: the first template the organization is granted,
 * so the live preview opens on something it can render. Falls back to the Amekit Sales and Collect follow-up email.
 */
export function defaultTemplatePreviewId(grants: readonly string[]): TemplatePreviewId {
  return TEMPLATE_PREVIEW_IDS.find((id) => grants.includes(id)) ?? "document-followup";
}

/**
 * Templates tab URL. The organization and the previewed template are optional. An explicit preview
 * is always written, even the default one, so a chosen template is not replaced by the granted default.
 */
export function templatesEmailHref(options: { org?: string | null; preview?: TemplatePreviewId } = {}): string {
  const params = new URLSearchParams({ tab: "templates" });
  if (options.org) params.set("org", options.org);
  if (options.preview) params.set("preview", options.preview);
  return `${EMAIL_PAGE}?${params.toString()}`;
}
