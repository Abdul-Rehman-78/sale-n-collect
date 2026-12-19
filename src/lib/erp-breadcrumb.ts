import { DOCUMENT_META, NAV_GROUPS } from "@/lib/nav";
import { isPathMatch } from "@/lib/erp-nav-groups";

function findActiveTitle(pathname: string) {
  if (pathname === "/add-inventory" || pathname.startsWith("/add-inventory/")) return "View/Edit Inventory";
  if (pathname === "/approvals/fiscalize") return "Approvals";
  if (pathname.startsWith("/approvals/fiscalize/")) return "Approvals";

  const newDoc = pathname.match(/^\/docs\/([^/]+)\/new$/);
  if (newDoc?.[1] && DOCUMENT_META[newDoc[1]]) {
    return `New ${DOCUMENT_META[newDoc[1]].title}`;
  }

  for (const group of NAV_GROUPS) {
    for (const item of group.items) {
      if (isPathMatch(pathname, item.href)) return item.label;
    }
  }
  return "Dashboard";
}

/** Purchase new-document routes that show under the Purchases section (e.g. Purchases / New Purchase Invoice). */
export function isPurchaseNewDocumentType(type: string): boolean {
  return type.startsWith("purchase_") || type === "import_purchase" || type === "goods_receipt";
}

/** Visible breadcrumb segments (e.g. Sales / Sale Invoice). */
export function getErpBreadcrumbSegments(pathname: string): string[] {
  if (pathname === "/maintain/import") return ["Maintain", "Import"];
  if (pathname.startsWith("/approvals/fiscalize/")) return ["Approvals", "Review"];
  if (pathname === "/add-inventory" || pathname.startsWith("/add-inventory/")) {
    // Inventory pages live under Maintain, so look the page up across every nav group.
    for (const group of NAV_GROUPS) {
      const item = group.items
        .filter((row) => isPathMatch(pathname, row.href))
        .sort((a, b) => b.href.length - a.href.length)[0];
      if (item) return item.label === group.label ? [group.label] : [group.label, item.label];
    }
  }
  if (pathname === "/purchases/import") return ["Purchases", "Import"];
  if (pathname.startsWith("/purchases/import/")) return ["Purchases", "Import", "Review"];
  if (pathname === "/sales/import") return ["Sales", "Import"];
  if (pathname.startsWith("/sales/import/")) return ["Sales", "Import", "Review"];
  const purchaseNew = pathname.match(/^\/docs\/([^/]+)\/new$/);
  if (purchaseNew?.[1] && isPurchaseNewDocumentType(purchaseNew[1]) && DOCUMENT_META[purchaseNew[1]]) {
    return ["Purchases", `New ${DOCUMENT_META[purchaseNew[1]].title}`];
  }
  const saleInvoice = pathname.match(/^\/docs\/sale_invoice(?:\/(.*))?$/);
  if (saleInvoice) {
    const rest = saleInvoice[1];
    if (!rest) return ["Sales", "Sale Invoice"];
    if (rest === "new") return ["Sales", "New Sale Invoice"];
    if (rest.endsWith("/print")) {
      const ref = decodeURIComponent(rest.replace(/\/print$/, ""));
      return ["Sales", "Sale Invoice", ref, "Print"];
    }
    return ["Sales", "Sale Invoice", decodeURIComponent(rest)];
  }
  const docDetail = pathname.match(/^\/docs\/([^/]+)\/([^/]+)(\/print)?$/);
  if (docDetail?.[1] && docDetail[2] !== "new") {
    const listHref = `/docs/${docDetail[1]}`;
    const group = NAV_GROUPS.find(
      (g) => (g.label === "Sales" || g.label === "Purchases") && g.items.some((item) => item.href === listHref),
    );
    const item = group?.items.find((row) => row.href === listHref);
    if (group && item) {
      const ref = decodeURIComponent(docDetail[2]);
      return docDetail[3] ? [group.label, item.label, ref, "Print"] : [group.label, item.label, ref];
    }
  }

  if (pathname.startsWith("/collections/")) {
    const group = NAV_GROUPS.find((entry) => entry.id === "collections");
    const item = group?.items
      .filter((row) => isPathMatch(pathname, row.href))
      .sort((a, b) => b.href.length - a.href.length)[0];
    if (group && item) return [group.label, item.label];
  }

  return [findActiveTitle(pathname)];
}

export function getErpBreadcrumbMobileTitle(pathname: string): string {
  const segments = getErpBreadcrumbSegments(pathname);
  return segments[segments.length - 1] ?? "Dashboard";
}

/** Parent route for the header back control; null on dashboard home. */
export function getErpBackHref(pathname: string): string | null {
  const path = pathname.replace(/\/$/, "") || "/";
  if (path === "/") return null;

  const docRoute = path.match(/^\/docs\/([^/]+)(?:\/(.*))?$/);
  if (docRoute) {
    const type = docRoute[1];
    const rest = docRoute[2];
    const listHref = `/docs/${type}`;
    if (!rest) return "/";
    if (rest === "new") return listHref;
    if (rest.endsWith("/print")) {
      return `${listHref}/${rest.replace(/\/print$/, "")}`;
    }
    return listHref;
  }

  const parts = path.split("/").filter(Boolean);
  if (parts.length <= 1) return "/";
  parts.pop();
  const parent = `/${parts.join("/")}`;
  // /collections has no standalone overview page; top-level collections pages go back to the Dashboard.
  if (parent === "/collections") return "/";
  return parent;
}
