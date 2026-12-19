import { DOCUMENT_META } from "@/lib/nav";
import { getErpBreadcrumbSegments, isPurchaseNewDocumentType } from "@/lib/erp-breadcrumb";
import { isEnglishOnlyErpRoute } from "@/lib/i18n/english-only-routes";
import { isPathMatch } from "@/lib/erp-nav-groups";
import { NAV_GROUPS } from "@/lib/nav";
import type { MessageKey } from "@/lib/i18n/message-keys";
import type { TFunction } from "@/lib/i18n/types";
import { docTitleKey, navItemKey } from "@/lib/i18n/nav-messages";

const SEGMENT_KEY: Record<string, string> = {
  Sales: "breadcrumb.sales",
  Purchases: "breadcrumb.purchases",
  Review: "breadcrumb.review",
  "Sale Invoice": "breadcrumb.saleInvoice",
  "New Sale Invoice": "breadcrumb.newSaleInvoice",
  Print: "breadcrumb.print",
  Dashboard: "breadcrumb.dashboard",
};

function titleToDocType(title: string): string | null {
  for (const [type, meta] of Object.entries(DOCUMENT_META)) {
    if (meta.title === title) return type;
  }
  return null;
}

function localizeSegment(segment: string, t: TFunction): string {
  const fixed = SEGMENT_KEY[segment];
  if (fixed) return t(fixed as MessageKey);

  if (segment.startsWith("New ")) {
    const rest = segment.slice(4);
    const docType = titleToDocType(rest);
    if (docType) {
      return t("breadcrumb.new", { title: t(docTitleKey(docType) as MessageKey) });
    }
  }

  for (const group of NAV_GROUPS) {
    for (const item of group.items) {
      if (item.label === segment) return t(navItemKey(item.href) as MessageKey);
    }
  }

  return segment;
}

export function getLocalizedBreadcrumbSegments(pathname: string, t: TFunction): string[] {
  const raw = getErpBreadcrumbSegments(pathname);
  if (isEnglishOnlyErpRoute(pathname)) return raw;
  return raw.map((seg) => localizeSegment(seg, t));
}

export function getLocalizedBreadcrumbMobileTitle(pathname: string, t: TFunction): string {
  const segments = getLocalizedBreadcrumbSegments(pathname, t);
  return segments[segments.length - 1] ?? t("breadcrumb.dashboard");
}

export function getLocalizedDocumentTitle(type: string, t: TFunction): string {
  const key = docTitleKey(type);
  const translated = t(key as MessageKey);
  return translated === key ? DOCUMENT_META[type]?.title ?? type : translated;
}

export { isPurchaseNewDocumentType, isPathMatch };
