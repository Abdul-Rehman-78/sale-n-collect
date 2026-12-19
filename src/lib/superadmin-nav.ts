export type CompanyTabId =
  | "details"
  | "access"
  | "usage"
  | "templates"
  | "fbr"
  | "ai"
  | "whatsapp"
  | "email";

const VALID_TABS: CompanyTabId[] = [
  "details",
  "access",
  "usage",
  "templates",
  "fbr",
  "ai",
  "whatsapp",
  "email",
];

export function parseCompanyTab(tab: string | null | undefined): CompanyTabId {
  if (!tab?.trim()) return "details";
  const normalized = tab.trim().toLowerCase();
  // Users and Features were merged into one Team & access tab. Old links keep working.
  if (normalized === "users" || normalized === "features" || normalized === "modules") return "access";
  if (VALID_TABS.includes(normalized as CompanyTabId) && normalized !== "details") {
    return normalized as CompanyTabId;
  }
  return "details";
}

export function companyTabHref(tenantId: string, tab: CompanyTabId): string {
  const base = `/superadmin/companies/${encodeURIComponent(tenantId)}`;
  if (tab === "details") return base;
  return `${base}?tab=${tab}`;
}

export const COMPANY_TABS: { id: CompanyTabId; label: string }[] = [
  { id: "details", label: "Details" },
  { id: "access", label: "Team & access" },
  { id: "usage", label: "Usage" },
  { id: "templates", label: "Templates" },
  { id: "fbr", label: "FBR" },
  { id: "ai", label: "AI" },
  { id: "whatsapp", label: "WhatsApp" },
  { id: "email", label: "Email" },
];
