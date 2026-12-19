import { normalizeRequestPathname } from "@/lib/pathname";

export type SuperadminBreadcrumbSegment = {
  label: string;
  /** Set on segments that are not the current page. */
  href?: string;
};

const COMPANY_DETAIL = /^\/superadmin\/companies\/([^/]+)$/;

function normalize(pathname: string): string {
  const withoutHash = pathname.split("#")[0] ?? pathname;
  return normalizeRequestPathname(withoutHash);
}

function decodeSegment(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function titleFromSlug(slug: string): string {
  const decoded = decodeSegment(slug);
  if (decoded.toLowerCase() === "api") return "API";
  if (decoded.toLowerCase() === "fbr") return "FBR";
  return decoded
    .split("-")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

/** Tenant id on `/superadmin/companies/{tenantId}`, otherwise null. */
export function getSuperadminCompanyTenantId(pathname: string): string | null {
  const match = normalize(pathname).match(COMPANY_DETAIL);
  if (!match?.[1]) return null;
  return decodeSegment(match[1]);
}

/**
 * Segments after the root label `Platform`.
 */
export function getSuperadminBreadcrumbSegments(pathname: string): SuperadminBreadcrumbSegment[] {
  const path = normalize(pathname);
  const tenantId = getSuperadminCompanyTenantId(path);
  if (tenantId) {
    // The company name lives in the page header card, so the trail stops at Companies.
    return [{ label: "Companies", href: "/superadmin/companies" }];
  }

  if (path === "/superadmin/companies") return [{ label: "Companies" }];
  if (path === "/superadmin/analytics") return [{ label: "Analytics" }];
  if (path === "/superadmin/profile") return [{ label: "Profile" }];
  if (path === "/superadmin/approvals") return [{ label: "Approvals" }];
  if (path === "/superadmin/templates") return [{ label: "Templates" }];
  if (path === "/superadmin/plans") return [{ label: "Plans" }];
  if (path === "/superadmin/settings") return [{ label: "Settings" }];
  if (path === "/superadmin/settings/ai") {
    return [
      { label: "Settings", href: "/superadmin/settings" },
      { label: "AI Providers" },
    ];
  }
  if (path === "/superadmin/settings/email") {
    return [
      { label: "Settings", href: "/superadmin/settings" },
      { label: "Email" },
    ];
  }
  if (path === "/superadmin/tax") {
    return [
      { label: "Settings", href: "/superadmin/settings" },
      { label: "Tax" },
    ];
  }

  const parts = path.split("/").filter(Boolean);
  const last = parts[parts.length - 1];
  if (!last || last === "superadmin") return [{ label: "Companies" }];
  return [{ label: titleFromSlug(last) }];
}

/** Parent route for the header back control. Null on top-level platform pages. */
export function getSuperadminBackHref(pathname: string): string | null {
  const path = normalize(pathname);
  if (getSuperadminCompanyTenantId(path)) return "/superadmin/companies";
  if (path === "/superadmin/tax") return "/superadmin/settings";
  if (path === "/superadmin/settings/ai") return "/superadmin/settings";
  if (path === "/superadmin/settings/email") return "/superadmin/settings";
  return null;
}

export function getSuperadminMobileTitle(pathname: string): string {
  const segments = getSuperadminBreadcrumbSegments(pathname);
  return segments[segments.length - 1]?.label ?? "Platform";
}
