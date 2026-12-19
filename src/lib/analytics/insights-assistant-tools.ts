import type { DocumentListRow } from "@/actions/documents";
import type { ErpAssistantPageContext } from "@/lib/assistant/erp-page-context";
import { filterPurchaseSideImports } from "@/lib/purchase-import/constants";
import {
  buildDocumentKpis,
  DOCUMENT_KPI_PERIOD,
} from "@/components/document-list/document-list-kpis";
import type { DashboardPeriod } from "@/lib/dashboard-metrics";
import {
  countFailedFbr,
  countPostedFbrBacklog,
  countPostedSaleInvoices,
  fiscalizationRateOnPostedEligible,
  fiscalizedOutputTax,
  grossPostedSalesTotal,
  isPostedDocument,
  isPurchaseSpendType,
  netPurchaseSpend,
  poCommittedValue,
} from "@/lib/analytics/cohorts";
import {
  buildPurchaseChainIndex,
  listGrnWithoutPostedPi,
  listOpenPostedPos,
} from "@/lib/analytics/document-chain";
import { aggregateFbrErrorCodes } from "@/lib/analytics/fbr-log-parse";
import type { InsightsPermissionSnapshot } from "@/lib/analytics/insights-permissions";
import { docsInWindow, periodWindow, type PeriodWindow } from "@/lib/analytics/period-bounds";
import type {
  InsightsAssistantTable,
  InsightsAssistantToolName,
  InsightsQueryPlanStep,
  InsightsToolResult,
} from "@/lib/llm/insights/insights-assistant-types";
import { pkr } from "@/lib/format";
import { documentPayableAmount } from "@/lib/invoice-templates/utility-bill/payable-total";
import type {
  Document,
  DocumentWithRelations,
  FbrSubmissionLog,
  Party,
  PurchaseDocumentImport,
} from "@/types/database";

export type InsightsAssistantToolDef = {
  name: InsightsAssistantToolName;
  label: string;
  description: string;
  requiresSales?: boolean;
  requiresPurchases?: boolean;
  requiresDocumentList?: boolean;
};

export type InsightsToolRunContext = {
  period: DashboardPeriod;
  window?: PeriodWindow;
  perms: InsightsPermissionSnapshot;
  sales: Document[];
  purchases: Document[];
  parties: Party[];
  imports: PurchaseDocumentImport[];
  fbrLogs: FbrSubmissionLog[];
  page?: ErpAssistantPageContext;
  documentListRows?: DocumentListRow[];
  documentDetail?: DocumentWithRelations | null;
};

const TOOL_DEFS: InsightsAssistantToolDef[] = [
  {
    name: "get_period_bounds",
    label: "Period window",
    description: "Return the active Insights period label and ISO date range (from/to).",
  },
  {
    name: "get_sales_summary",
    label: "Sales summary",
    description: "Gross posted sales, invoice count, and fiscalization rate for the selected period.",
    requiresSales: true,
  },
  {
    name: "get_fbr_queue",
    label: "FBR queue",
    description:
      "All-time posted invoices awaiting FBR fiscalization, failed count, and awaiting (non-failed) backlog.",
    requiresSales: true,
  },
  {
    name: "get_fbr_top_errors",
    label: "FBR error codes",
    description: "Top PRAL validation error codes from recent failed fiscalization attempts.",
    requiresSales: true,
  },
  {
    name: "get_top_customers",
    label: "Top customers",
    description: "Top customers by gross posted sales in the selected period.",
    requiresSales: true,
  },
  {
    name: "get_purchase_summary",
    label: "Purchase summary",
    description: "Net PI spend, PO commitment, open PO count, and direct PI share for the period.",
    requiresPurchases: true,
  },
  {
    name: "list_open_purchase_orders",
    label: "Open purchase orders",
    description: "Posted POs without a linked GRN (all-time procurement chain).",
    requiresPurchases: true,
  },
  {
    name: "count_grn_without_pi",
    label: "GRN without PI",
    description: "Posted goods receipts that still need a purchase invoice.",
    requiresPurchases: true,
  },
  {
    name: "get_top_vendors",
    label: "Top vendors",
    description: "Top vendors by net posted PI spend in the selected period.",
    requiresPurchases: true,
  },
  {
    name: "get_pdf_import_funnel",
    label: "PDF import funnel",
    description: "Purchase PDF import counts: uploaded, extracted, draft-linked, and posted.",
    requiresPurchases: true,
  },
  {
    name: "get_document_list_summary",
    label: "Document list KPIs",
    description:
      "Totals shown on a document list screen (e.g. Sale Invoice list): all rows in the list, matching KPI cards—not the Insights period window.",
    requiresDocumentList: true,
  },
  {
    name: "search_documents",
    label: "Search documents (read-only)",
    description:
      "Filter documents on the current list by status or FBR state; returns a bounded table (read-only tenant data).",
    requiresDocumentList: true,
  },
  {
    name: "get_document_detail",
    label: "Single document summary",
    description:
      "Read-only summary of one document by number (e.g. SI-0154): header, customer, FBR, totals, and line items.",
  },
];

export function listInsightsTools(
  perms: InsightsPermissionSnapshot,
  page?: ErpAssistantPageContext
): InsightsAssistantToolDef[] {
  return TOOL_DEFS.filter((tool) => {
    if (tool.requiresSales && !perms.canViewSales) return false;
    if (tool.requiresPurchases && !perms.canViewPurchases) return false;
    if (tool.requiresDocumentList && !page?.documentType) return false;
    return true;
  });
}

function partyMap(parties: Party[]) {
  return new Map(parties.map((p) => [p.id, p.name]));
}

function resolveWindow(ctx: InsightsToolRunContext): PeriodWindow {
  return ctx.window ?? periodWindow(ctx.period);
}

function denied(tool: InsightsAssistantToolName, ctx: InsightsToolRunContext): InsightsToolResult | null {
  const def = TOOL_DEFS.find((t) => t.name === tool);
  if (!def) return { summary: "Unknown tool.", facts: [] };
  if (def.requiresSales && !ctx.perms.canViewSales) {
    return { summary: "Your role cannot view sales analytics.", facts: [] };
  }
  if (def.requiresPurchases && !ctx.perms.canViewPurchases) {
    return { summary: "Your role cannot view purchase analytics.", facts: [] };
  }
  if (def.requiresDocumentList && !ctx.page?.documentType) {
    return {
      summary: "Open a document list (e.g. Sale Invoice) to query list KPIs.",
      facts: [],
    };
  }
  return null;
}

function documentListKind(type: string): "sale" | "purchase" | "register" {
  if (type.startsWith("purchase") || type === "goods_receipt" || type === "purchase_order") {
    return "purchase";
  }
  if (type.startsWith("sale")) return "sale";
  return "register";
}

export function runInsightsTool(
  tool: InsightsAssistantToolName,
  ctx: InsightsToolRunContext,
  _args?: Record<string, unknown>
): InsightsToolResult {
  const deny = denied(tool, ctx);
  if (deny) return deny;

  const window = resolveWindow(ctx);
  const salesWindow = docsInWindow(ctx.sales, window.from, window.to);
  const purchasesWindow = docsInWindow(ctx.purchases, window.from, window.to);
  const names = partyMap(ctx.parties);
  const chain = buildPurchaseChainIndex(ctx.purchases);

  switch (tool) {
    case "get_period_bounds": {
      const periodLabel =
        ctx.period === "daily" ? "Daily" : ctx.period === "weekly" ? "Weekly" : "Monthly";
      return {
        summary: `Using the ${periodLabel} Insights window (${window.from} to ${window.to}).`,
        facts: [`Period preset: ${ctx.period}`, `From: ${window.from}`, `To: ${window.to}`],
      };
    }
    case "get_sales_summary": {
      const fiscal = fiscalizationRateOnPostedEligible(salesWindow);
      const gross = grossPostedSalesTotal(salesWindow);
      const count = countPostedSaleInvoices(salesWindow);
      return {
        summary: `Gross posted sales are ${pkr(gross)} across ${count} invoice${count === 1 ? "" : "s"} in this period. Fiscalization rate on posted eligible invoices is ${fiscal.rate}% (${fiscal.fiscalized}/${fiscal.eligible}).`,
        facts: [
          `Output tax (fiscalized in period): ${pkr(fiscalizedOutputTax(salesWindow))}`,
          `Draft invoices in period: ${salesWindow.filter((d) => d.status === "draft").length}`,
        ],
      };
    }
    case "get_fbr_queue": {
      const backlog = countPostedFbrBacklog(ctx.sales);
      const failed = countFailedFbr(ctx.sales);
      const awaiting = Math.max(0, backlog - failed);
      return {
        summary: `${backlog} posted invoice${backlog === 1 ? "" : "s"} are open on FBR (${failed} failed, ${awaiting} awaiting fiscalization). These counts are all-time, not limited to the selected period.`,
        facts: [
          `Failed open: ${failed}`,
          `Awaiting fiscalization (excludes failed): ${awaiting}`,
        ],
      };
    }
    case "get_fbr_top_errors": {
      const failedIds = new Set(
        ctx.sales.filter((d) => d.fbrStatus === "failed").map((d) => d.id)
      );
      const errors = aggregateFbrErrorCodes(ctx.fbrLogs, failedIds).slice(0, 8);
      if (!errors.length) {
        return {
          summary: "No PRAL error codes found in recent FBR submission logs for failed invoices.",
          facts: [],
        };
      }
      const table: InsightsAssistantTable = {
        title: "Top FBR error codes",
        columns: [
          { key: "code", label: "Code" },
          { key: "count", label: "Count" },
          { key: "sample", label: "Sample message" },
        ],
        rows: errors.map((row) => ({
          code: row.code,
          count: row.count,
          sample: row.sampleMessage,
        })),
      };
      return {
        summary: `Most common PRAL error is ${errors[0].code} (${errors[0].count} occurrence${errors[0].count === 1 ? "" : "s"}).`,
        facts: errors.slice(0, 3).map((e) => `${e.code}: ${e.count}`),
        table,
      };
    }
    case "get_top_customers": {
      const byParty = new Map<string, number>();
      for (const doc of salesWindow.filter((d) => d.status === "posted" && d.type !== "sale_return")) {
        const key = doc.partyId || "unknown";
        byParty.set(key, (byParty.get(key) || 0) + documentPayableAmount(doc));
      }
      const ranked = [...byParty.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
      if (!ranked.length) {
        return { summary: "No posted sales in this period to rank customers.", facts: [] };
      }
      const table: InsightsAssistantTable = {
        title: "Top customers (gross posted)",
        columns: [
          { key: "rank", label: "#" },
          { key: "name", label: "Customer" },
          { key: "amount", label: "Amount" },
        ],
        rows: ranked.map(([partyId, amount], index) => ({
          rank: index + 1,
          name: ctx.perms.canViewCustomers
            ? names.get(partyId) || `Customer ${index + 1}`
            : `Customer #${index + 1}`,
          amount: pkr(amount),
        })),
      };
      const top = ranked[0];
      const topName = ctx.perms.canViewCustomers
        ? names.get(top[0]) || "Top customer"
        : "Your top customer";
      return {
        summary: `${topName} leads this period at ${pkr(top[1])}.`,
        facts: ranked.map(
          ([partyId, amount], index) =>
            `#${index + 1} ${ctx.perms.canViewCustomers ? names.get(partyId) || "Customer" : "Customer"}: ${pkr(amount)}`
        ),
        table,
      };
    }
    case "get_purchase_summary": {
      const postedPi = purchasesWindow.filter(
        (d) => isPostedDocument(d) && isPurchaseSpendType(d.type)
      ).length;
      const openPo = listOpenPostedPos(ctx.purchases, chain).length;
      const grnGap = listGrnWithoutPostedPi(ctx.purchases, chain).length;
      return {
        summary: `Net PI spend is ${pkr(netPurchaseSpend(purchasesWindow))} this period. PO commitment in period: ${pkr(poCommittedValue(purchasesWindow))}.`,
        facts: [
          `Open posted POs without GRN (all-time): ${openPo}`,
          `GRNs without PI (all-time): ${grnGap}`,
          `Posted PI documents in period: ${postedPi}`,
        ],
      };
    }
    case "list_open_purchase_orders": {
      const openPos = listOpenPostedPos(ctx.purchases, chain)
        .sort((a, b) => a.date.localeCompare(b.date))
        .slice(0, 10);
      const table: InsightsAssistantTable = {
        title: "Open posted POs (no GRN)",
        columns: [
          { key: "number", label: "PO" },
          { key: "vendor", label: "Vendor" },
          { key: "value", label: "Value" },
        ],
        rows: openPos.map((doc) => ({
          number: doc.number,
          vendor: names.get(doc.partyId || "") || "Vendor",
          value: pkr(doc.grandTotal),
        })),
      };
      return {
        summary: openPos.length
          ? `${openPos.length} open posted PO${openPos.length === 1 ? "" : "s"} without GRN (showing up to 10).`
          : "No open posted POs without GRN.",
        facts: openPos.slice(0, 5).map((d) => `${d.number}: ${pkr(d.grandTotal)}`),
        table: openPos.length ? table : undefined,
      };
    }
    case "count_grn_without_pi": {
      const grns = listGrnWithoutPostedPi(ctx.purchases, chain);
      return {
        summary: grns.length
          ? `${grns.length} posted GRN${grns.length === 1 ? "" : "s"} still need a purchase invoice.`
          : "All posted GRNs have a linked purchase invoice.",
        facts: grns.slice(0, 8).map((d) => d.number),
      };
    }
    case "get_top_vendors": {
      const vendorSpend = new Map<string, number>();
      for (const doc of purchasesWindow) {
        if (!isPostedDocument(doc) || !isPurchaseSpendType(doc.type)) continue;
        const key = doc.partyId || "unknown";
        vendorSpend.set(key, (vendorSpend.get(key) || 0) + doc.grandTotal);
      }
      for (const doc of purchasesWindow) {
        if (!isPostedDocument(doc) || doc.type !== "purchase_return") continue;
        const key = doc.partyId || "unknown";
        vendorSpend.set(key, (vendorSpend.get(key) || 0) - Math.abs(doc.grandTotal));
      }
      const ranked = [...vendorSpend.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
      if (!ranked.length) {
        return { summary: "No posted PI spend in this period to rank vendors.", facts: [] };
      }
      const table: InsightsAssistantTable = {
        title: "Top vendors (net PI)",
        columns: [
          { key: "name", label: "Vendor" },
          { key: "spend", label: "Spend" },
        ],
        rows: ranked.map(([partyId, amount]) => ({
          name: names.get(partyId) || "Vendor",
          spend: pkr(amount),
        })),
      };
      return {
        summary: `Top vendor this period: ${names.get(ranked[0][0]) || "Vendor"} at ${pkr(ranked[0][1])}.`,
        facts: ranked.map(([id, amt]) => `${names.get(id) || "Vendor"}: ${pkr(amt)}`),
        table,
      };
    }
    case "get_document_list_summary": {
      const rows = ctx.documentListRows ?? [];
      const docType = ctx.page?.documentType ?? "sale_invoice";
      const kind = documentListKind(docType);
      const kpis = buildDocumentKpis(rows, kind);
      const failed = rows.filter((r) => !r.cancelled && r.fbrStatus === "failed").length;
      const draftFbr = rows.filter((r) => !r.cancelled && r.fbrStatus === "draft").length;
      return {
        summary: `${ctx.page?.label ?? "Document list"}: ${kpis.hero.label} ${kpis.hero.value} (sum of posted rows in this list). ${kpis.count.label}: ${kpis.count.value}, Posted: ${kpis.posted.value}, ${kpis.fourth.label}: ${kpis.fourth.value}. Sparkline uses ${DOCUMENT_KPI_PERIOD}; KPI totals include all invoices in the list, not only the last 28 days.`,
        facts: [
          `Document type: ${docType}`,
          `FBR failed on list: ${failed}`,
          `FBR draft on list: ${draftFbr}`,
          "Insights header period (Daily/Weekly/Monthly) is separate—use get_sales_summary for period analytics.",
        ],
        table: {
          title: "List breakdown",
          columns: [
            { key: "metric", label: "Metric" },
            { key: "value", label: "Value" },
          ],
          rows: [
            { metric: kpis.hero.label, value: kpis.hero.value },
            { metric: kpis.count.label, value: kpis.count.value },
            { metric: "Posted", value: kpis.posted.value },
            { metric: kpis.fourth.label, value: kpis.fourth.value },
          ],
        },
      };
    }
    case "get_document_detail": {
      const numberArg =
        typeof _args?.number === "string"
          ? _args.number.trim().toUpperCase()
          : undefined;
      const doc = ctx.documentDetail;
      if (!doc || (numberArg && doc.number.toUpperCase() !== numberArg)) {
        return {
          summary: numberArg
            ? `Could not load ${numberArg}. Check the number and your permission to view that document type.`
            : "Specify a document number (e.g. SI-0154) to summarize one invoice.",
          facts: [],
        };
      }
      const partyName =
        names.get(doc.partyId || "") ||
        ctx.documentListRows?.find((r) => r.number === doc.number)?.partyName ||
        "—";
      const lines = doc.lines ?? [];
      const linePreview = lines.slice(0, 15);
      const table: InsightsAssistantTable = {
        title: `Line items (${linePreview.length}${lines.length > linePreview.length ? ` of ${lines.length}` : ""})`,
        columns: [
          { key: "description", label: "Item" },
          { key: "qty", label: "Qty" },
          { key: "rate", label: "Rate" },
          { key: "tax", label: "Tax %" },
          { key: "amount", label: "Line total" },
        ],
        rows: linePreview.map((line) => ({
          description: line.description?.slice(0, 80) || "—",
          qty: line.qty,
          rate: pkr(line.rate),
          tax: line.taxRate ?? 0,
          amount: pkr(line.amount ?? line.qty * line.rate),
        })),
      };
      const irn = doc.fbrIrn ? ` IRN: ${doc.fbrIrn}.` : "";
      return {
        summary: `${doc.number} (${doc.type.replace(/_/g, " ")}) dated ${doc.date}: ${partyName}. Status ${doc.status}, FBR ${doc.fbrStatus}.${irn} Grand total ${pkr(documentPayableAmount(doc))} (tax ${pkr(doc.taxAmount)}, ${lines.length} line${lines.length === 1 ? "" : "s"}).`,
        facts: [
          `Subtotal: ${pkr(doc.subtotal)}`,
          doc.notes ? `Notes: ${doc.notes.slice(0, 120)}` : "Notes: —",
          doc.poNo ? `PO No: ${doc.poNo}` : "",
        ].filter(Boolean),
        table,
      };
    }
    case "search_documents": {
      const rows = ctx.documentListRows ?? [];
      const numberFilter =
        typeof _args?.number === "string" ? _args.number.trim().toUpperCase() : undefined;
      const statusFilter =
        typeof _args?.status === "string" ? _args.status.toLowerCase() : undefined;
      const fbrFilter =
        typeof _args?.fbrStatus === "string" ? _args.fbrStatus.toLowerCase() : undefined;
      const limit = Math.min(50, Math.max(1, Number(_args?.limit) || 15));
      let filtered = rows.filter((r) => !r.cancelled);
      if (numberFilter) {
        filtered = filtered.filter((r) => r.number.toUpperCase() === numberFilter);
      }
      if (statusFilter) filtered = filtered.filter((r) => r.status === statusFilter);
      if (fbrFilter) filtered = filtered.filter((r) => r.fbrStatus === fbrFilter);
      const slice = filtered.slice(0, limit);
      if (!slice.length) {
        return {
          summary: "No documents match the filters on this list (read-only query).",
          facts: [],
        };
      }
      const table: InsightsAssistantTable = {
        title: `Documents (${slice.length} shown)`,
        columns: [
          { key: "number", label: "Number" },
          { key: "customer", label: "Party" },
          { key: "date", label: "Date" },
          { key: "status", label: "Status" },
          { key: "fbr", label: "FBR" },
          { key: "total", label: "Total (PKR)" },
        ],
        rows: slice.map((r) => ({
          number: r.number,
          customer: r.partyName,
          date: r.date,
          status: r.status,
          fbr: r.fbrStatus,
          total: pkr(r.grandTotal),
        })),
      };
      return {
        summary: `Showing ${slice.length} row(s) from the current document list (read-only).`,
        facts: [`Filtered from ${rows.length} list rows`],
        table,
      };
    }
    case "get_pdf_import_funnel": {
      const purchaseImports = filterPurchaseSideImports(ctx.imports);
      const funnel = {
        uploaded: purchaseImports.length,
        extracted: purchaseImports.filter(
          (r) => r.extractionStatus === "needs_review" || r.extractionStatus === "linked"
        ).length,
        draftLinked: purchaseImports.filter((r) => r.documentId).length,
        posted: purchaseImports.filter((r) => {
          if (!r.documentId) return false;
          const doc = ctx.purchases.find((d) => d.id === r.documentId);
          return doc?.status === "posted";
        }).length,
      };
      return {
        summary: `PDF import funnel: ${funnel.uploaded} uploaded, ${funnel.extracted} extracted, ${funnel.draftLinked} linked to drafts, ${funnel.posted} posted.`,
        facts: [
          `Uploaded: ${funnel.uploaded}`,
          `Extracted: ${funnel.extracted}`,
          `Draft linked: ${funnel.draftLinked}`,
          `Posted: ${funnel.posted}`,
        ],
      };
    }
    default:
      return { summary: "Unsupported tool.", facts: [] };
  }
}

export function defaultQueryPlanStep(tool: InsightsAssistantToolName): InsightsQueryPlanStep {
  const def = TOOL_DEFS.find((t) => t.name === tool);
  return { tool, label: def?.label ?? tool };
}

export function composeAssistantAnswer(plan: InsightsQueryPlanStep[], results: InsightsToolResult[]): string {
  const parts = results.map((r) => r.summary).filter(Boolean);
  if (!parts.length) {
    return "I could not find an answer with your current permissions.";
  }
  return parts.join("\n\n");
}

export function mergeToolTables(results: InsightsToolResult[]): InsightsAssistantTable | undefined {
  return results.find((r) => r.table)?.table;
}
