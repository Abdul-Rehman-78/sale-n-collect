export type ErpAssistantPageContext = {
  pathname: string;
  label: string;
  documentType: string | null;
  hints: string[];
};

const DOC_ROUTE = /^\/docs\/([^/]+)/;

export function resolveErpPageFromPath(pathname: string): ErpAssistantPageContext {
  const docMatch = pathname.match(DOC_ROUTE);
  if (docMatch) {
    const documentType = docMatch[1];
    const label =
      documentType === "sale_invoice"
        ? "Sale Invoice list"
        : documentType === "sale_invoice_nontax"
          ? "Non-tax sale invoice list"
          : documentType.replace(/_/g, " ");
    return {
      pathname,
      label,
      documentType,
      hints: [
        `User is viewing the ${label} screen.`,
        "Prefer get_document_list_summary for KPI cards on this page.",
        "Use search_documents to list rows from this document type.",
      ],
    };
  }
  if (pathname === "/ai") {
    return {
      pathname,
      label: "Insights",
      documentType: null,
      hints: ["User is on Insights; period header applies to analytics tools."],
    };
  }
  if (pathname === "/") {
    return {
      pathname,
      label: "Dashboard",
      documentType: null,
      hints: ["Home dashboard; Insights period toggle applies when present."],
    };
  }
  if (pathname.startsWith("/purchases")) {
    return {
      pathname,
      label: "Purchases",
      documentType: null,
      hints: ["Purchases module; use purchase analytics tools when relevant."],
    };
  }
  return {
    pathname,
    label: "ERP",
    documentType: null,
    hints: [],
  };
}
