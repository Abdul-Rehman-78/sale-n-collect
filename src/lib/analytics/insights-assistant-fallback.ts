import { extractDocumentNumberFromQuestion } from "@/lib/assistant/extract-document-ref";
import type { ErpAssistantPageContext } from "@/lib/assistant/erp-page-context";
import type { InsightsTab } from "@/lib/analytics/insights-permissions";
import type { InsightsPermissionSnapshot } from "@/lib/analytics/insights-permissions";
import {
  defaultQueryPlanStep,
  listInsightsTools,
} from "@/lib/analytics/insights-assistant-tools";
import type {
  InsightsAssistantToolName,
  InsightsQueryPlanStep,
} from "@/lib/llm/insights/insights-assistant-types";

/*
 * Whole-word keyword patterns. Plain substring checks made "important" match the
 * import tool and "wholesale" match sales, so every term is anchored to word edges.
 */
const DOC_LIST_TERMS = /\b(page|list|screen|kpis?|analy[sz]e|total sales|total invoices?)\b/;
const PERIOD_FOLLOWUP_TERMS = /\b(period|month\w*|compar\w*|insight\w*)\b/;
const FAILED_TERMS = /\bfailed\b/;
const FBR_TERMS = /\b(fbr|fiscal\w*|irn|pral)\b/;
const FBR_ERROR_TERMS = /\b(errors?|codes?|0052|failed)\b/;
const CUSTOMER_TERMS = /\b(customers?|buyers?|clients?)\b/;
const VENDOR_TERMS = /\b(vendors?|suppliers?)\b/;
const PO_TERMS = /\b(pos?|purchase orders?)\b/;
const GRN_TERMS = /\b(grns?|goods receipts?)\b/;
const IMPORT_TERMS = /\b(imports?|imported|importing|pdfs?|uploads?|uploaded|uploading)\b/;
const PURCHASE_TERMS = /\b(purchases?|spend|spent|expenses?|procurement|pi)\b/;
const SALES_TERMS = /\b(sales?|revenue|gross|invoices?)\b/;
const SALES_LIST_TERMS = /\b(list|total)\b/;
const PERIOD_TERMS = /\b(period|window|range|when)\b/;

export function pickInsightsToolsFromQuestion(
  question: string,
  perms: InsightsPermissionSnapshot,
  tab?: InsightsTab | null,
  page?: ErpAssistantPageContext
): InsightsQueryPlanStep[] | null {
  const q = question.toLowerCase().trim();
  if (!q) return null;
  const allowed = new Set(listInsightsTools(perms, page).map((t) => t.name));

  const pick = (tool: InsightsAssistantToolName): InsightsQueryPlanStep | null =>
    allowed.has(tool) ? defaultQueryPlanStep(tool) : null;

  const docNumber = extractDocumentNumberFromQuestion(question);
  if (docNumber) {
    const detail = pick("get_document_detail");
    if (detail) {
      return [{ ...detail, label: `Summarize ${docNumber}`, args: { number: docNumber } }];
    }
  }

  const onDocList = Boolean(page?.documentType) && DOC_LIST_TERMS.test(q);
  if (onDocList) {
    const list = pick("get_document_list_summary");
    const steps: InsightsQueryPlanStep[] = [];
    if (list) steps.push(list);
    if (
      perms.canViewSales &&
      page?.documentType?.startsWith("sale") &&
      PERIOD_FOLLOWUP_TERMS.test(q)
    ) {
      const periodSales = pick("get_sales_summary");
      if (periodSales) steps.push(periodSales);
    }
    if (steps.length) return steps;
  }

  if (FAILED_TERMS.test(q) && page?.documentType?.startsWith("sale") && perms.canViewSales) {
    const search = pick("search_documents");
    if (search) {
      return [{ ...search, args: { fbrStatus: "failed", limit: 20 } }];
    }
  }

  if (FBR_TERMS.test(q) && perms.canViewSales) {
    if (FBR_ERROR_TERMS.test(q)) {
      const err = pick("get_fbr_top_errors");
      if (err) return [err];
    }
    const queue = pick("get_fbr_queue");
    if (queue) return [queue];
  }

  if (CUSTOMER_TERMS.test(q) && perms.canViewSales) {
    const top = pick("get_top_customers");
    if (top) return [top];
  }

  if (VENDOR_TERMS.test(q) && perms.canViewPurchases) {
    const vendors = pick("get_top_vendors");
    if (vendors) return [vendors];
  }

  if (PO_TERMS.test(q) && perms.canViewPurchases) {
    const pos = pick("list_open_purchase_orders");
    if (pos) return [pos];
  }

  if (GRN_TERMS.test(q) && perms.canViewPurchases) {
    const grn = pick("count_grn_without_pi");
    if (grn) return [grn];
  }

  if (IMPORT_TERMS.test(q) && perms.canViewPurchases) {
    const funnel = pick("get_pdf_import_funnel");
    if (funnel) return [funnel];
  }

  if (PURCHASE_TERMS.test(q) && perms.canViewPurchases) {
    const purchase = pick("get_purchase_summary");
    if (purchase) return [purchase];
  }

  if (SALES_TERMS.test(q) && perms.canViewSales) {
    if (page?.documentType?.startsWith("sale") && SALES_LIST_TERMS.test(q)) {
      const list = pick("get_document_list_summary");
      if (list) return [list];
    }
    const sales = pick("get_sales_summary");
    if (sales) return [sales];
  }

  if (PERIOD_TERMS.test(q)) {
    const bounds = pick("get_period_bounds");
    if (bounds) return [bounds];
  }

  // No keyword matched: return null so the caller treats the question as out of scope
  // instead of guessing a tool.
  return null;
}

export function defaultInsightsSuggestions(
  perms: InsightsPermissionSnapshot,
  tab?: InsightsTab | null,
  page?: ErpAssistantPageContext
): string[] {
  const suggestions: string[] = [];
  if (page?.documentType === "sale_invoice") {
    return [
      "Summarize this Sale Invoice list",
      "Which invoices failed FBR on this list?",
      "Gross sales for Insights period",
      "Total sales this period",
      "What are my top FBR errors?",
      "Invoices pending FBR fiscalization",
    ];
  }
  if (perms.canViewSales) {
    suggestions.push("What is my FBR backlog?");
    suggestions.push("Gross posted sales this period");
    suggestions.push("Top customers this period");
  }
  if (perms.canViewPurchases) {
    suggestions.push("Net PI spend this period");
    suggestions.push("Open POs without GRN");
    suggestions.push("GRNs without purchase invoice");
    suggestions.push("Top vendors this period");
    suggestions.push("Total purchases this period");
    suggestions.push("Purchase summary for this period");
  }
  if (tab === "purchases" && perms.canViewPurchases) {
    return suggestions.filter((s) => /purchase|PO|GRN|PI|vendor/i.test(s)).slice(0, 6);
  }
  return suggestions.slice(0, 6);
}
