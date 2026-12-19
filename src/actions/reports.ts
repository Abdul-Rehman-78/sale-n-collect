"use server";

import { buildInsightFactsForPeriod } from "@/actions/analytics";
import {
  countPostedFbrBacklog,
  countFailedFbr,
  grossPostedSalesTotal,
  netPurchaseSpend,
} from "@/lib/analytics/cohorts";
import { docsInWindow, periodWindow } from "@/lib/analytics/period-bounds";
import { resolveInsightsPermissions } from "@/lib/analytics/insights-permissions";
import { loadInsightsDocumentBundle } from "@/lib/analytics/queries";
import { documentPayableAmount } from "@/lib/invoice-templates/utility-bill/payable-total";
import { applyPrintedBillTotals } from "@/lib/invoice-templates/utility-bill/server";
import { db } from "@/lib/db";
import type { PermissionKey } from "@/lib/permissions/catalog";
import {
  guardPermission,
  requireSessionPermissions,
} from "@/lib/permissions/session-guard";
import type { JournalEntryWithLines } from "@/types/database";

export type ReportRow = Record<string, string | number>;

const REPORT_VIEW_KEY: Record<string, PermissionKey> = {
  sale: "reports.sale.view" as PermissionKey,
  main: "reports.main.view" as PermissionKey,
  purchase: "reports.purchase.view" as PermissionKey,
  inventory: "reports.inventory.view" as PermissionKey,
  financial: "reports.financial.view" as PermissionKey,
  ledger: "reports.ledger.view" as PermissionKey,
  "cash-book": "journal.cash_book.view" as PermissionKey,
  salary: "reports.salary.view" as PermissionKey,
  "fixed-asset": "reports.fixed_asset.view" as PermissionKey,
  job: "reports.job.view" as PermissionKey,
  production: "reports.production.view" as PermissionKey,
};

export async function runReport(kind: string, from: string, to: string, view: string) {
  const { permissions } = await requireSessionPermissions();
  const viewKey = REPORT_VIEW_KEY[kind];
  if (viewKey) {
    guardPermission(viewKey, permissions);
  }
  if (kind === "sale" || kind === "main") {
    const docs = await db.document.findMany({
      where: {
        type: { in: ["sale_invoice", "sale_invoice_nontax", "sale_return"] },
        date: { gte: from, lte: to },
        cancelled: false,
      },
      orderBy: { date: "asc" },
    });
    // Bills count at the total their printed copy shows (in memory only).
    await applyPrintedBillTotals(docs);
    if (view === "summarized") {
      const total = docs.reduce((s, d) => s + (d.type === "sale_return" ? -documentPayableAmount(d) : documentPayableAmount(d)), 0);
      const tax = docs.reduce((s, d) => s + d.taxAmount, 0);
      return [{ metric: "Net sales", amount: total }, { metric: "Sales tax", amount: tax }, { metric: "Documents", amount: docs.length }];
    }
    return docs.map((d) => ({
      date: d.date,
      number: d.number,
      type: d.type,
      fbr: d.fbrStatus,
      irn: d.fbrIrn || "",
      total: documentPayableAmount(d),
    }));
  }

  if (kind === "purchase") {
    const docs = await db.document.findMany({
      where: {
        type: { in: ["purchase_invoice", "purchase_invoice_nontax", "import_purchase", "purchase_return"] },
        date: { gte: from, lte: to },
        cancelled: false,
      },
    });
    return docs.map((d) => ({ date: d.date, number: d.number, type: d.type, total: d.grandTotal }));
  }

  if (kind === "inventory") {
    const items = await db.item.findMany();
    const moves = await db.stockMove.findMany();
    return items.map((i) => {
      const qty = moves.filter((m) => m.itemId === i.id).reduce((s, m) => s + m.qty, 0);
      return { sku: i.sku, name: i.name, qty, reorder: i.reorderLevel, status: qty <= i.reorderLevel ? "Low" : "OK" };
    });
  }

  if (kind === "financial" || kind === "ledger") {
    const entries = (await db.journalEntry.findMany({
      where: { date: { gte: from, lte: to } },
      include: { lines: true },
    })) as JournalEntryWithLines[];
    const accounts = await db.account.findMany();
    if (kind === "ledger") {
      const rows: ReportRow[] = [];
      for (const e of entries) {
        for (const l of e.lines) {
          const acc = accounts.find((a) => a.id === l.accountId);
          rows.push({ date: e.date, number: e.number, account: acc?.name || "", debit: l.debit, credit: l.credit, memo: l.memo || e.memo });
        }
      }
      return rows;
    }
    return accounts.map((a) => {
      const debit = entries.flatMap((e) => e.lines).filter((l) => l.accountId === a.id).reduce((s, l) => s + l.debit, 0);
      const credit = entries.flatMap((e) => e.lines).filter((l) => l.accountId === a.id).reduce((s, l) => s + l.credit, 0);
      return { code: a.code, account: a.name, type: a.type, debit, credit, balance: debit - credit };
    });
  }

  if (kind === "cash-book") {
    const txns = await db.cashTxn.findMany({ where: { date: { gte: from, lte: to } } });
    return txns.map((t) => ({ date: t.date, kind: t.kind, method: t.method, amount: t.amount, reference: t.reference }));
  }

  if (kind === "salary") {
    const [runs, lines, employees] = await Promise.all([
      db.payrollRun.findMany({ orderBy: { period: "desc" } }),
      db.payrollLine.findMany(),
      db.employee.findMany(),
    ]);
    const employeeMap = new Map(employees.map((row) => [row.id, row.name]));
    return lines.map((line) => ({
      period: runs.find((run) => run.id === line.payrollRunId)?.period || "",
      employee: employeeMap.get(line.employeeId) || line.employeeId,
      baseSalary: line.baseSalary,
      advanceDeduction: line.advanceDeduction,
      overtimeAmount: line.overtimeAmount,
      loanDeduction: line.loanDeduction,
      netPay: line.netPay,
      paidDate: line.paidDate,
      status: line.status,
    }));
  }

  if (kind === "fixed-asset") {
    const assets = await db.asset.findMany();
    return assets.map((a) => ({ name: a.name, cost: a.cost, status: a.status, date: a.date }));
  }

  if (kind === "job") {
    const jobs = await db.job.findMany();
    return jobs.map((j) => ({ name: j.name, status: j.status }));
  }

  if (kind === "production") {
    const docs = await db.document.findMany({
      where: { type: { in: ["production_order", "material_issue", "production_receipt"] } },
    });
    return docs.map((d) => ({ date: d.date, number: d.number, type: d.type, status: d.status }));
  }

  return [];
}

export async function askBusiness(question: string) {
  const { permissions } = await requireSessionPermissions();
  guardPermission("main.ai.ask" as PermissionKey, permissions);
  const perms = resolveInsightsPermissions(permissions);
  const q = question.toLowerCase();
  const facts = await buildInsightFactsForPeriod("monthly");
  const window = periodWindow("monthly");
  const { sales, purchases } = await loadInsightsDocumentBundle();
  const salesWindow = docsInWindow(sales, window.from, window.to);
  const purchasesWindow = docsInWindow(purchases, window.from, window.to);

  const inventoryAllowed = permissions.keys.has("reports.inventory.view" as PermissionKey);

  if ((q.includes("fbr") || q.includes("fiscal") || q.includes("irn")) && perms.canViewSales) {
    const backlog = countPostedFbrBacklog(sales);
    const failed = countFailedFbr(sales);
    const fiscalized = facts.sales?.fiscalizationRate ?? 0;
    return {
      answer: `${backlog} posted invoice${backlog === 1 ? "" : "s"} await FBR fiscalization. ${failed} failed. Fiscalization rate this month: ${fiscalized}%.`,
      facts: [
        `Backlog: ${backlog}`,
        `Failed: ${failed}`,
        facts.sales?.topErrorCode ? `Top error: ${facts.sales.topErrorCode}` : "No dominant PRAL error",
      ],
    };
  }

  if ((q.includes("purchase") || q.includes("vendor") || q.includes("po")) && perms.canViewPurchases) {
    const spend = facts.purchases?.netPiSpend ?? 0;
    return {
      answer: `Net PI spend this month is ${Math.round(spend).toLocaleString("en-PK")} PKR. Open POs: ${facts.purchases?.openPoCount ?? 0}. GRNs without PI: ${facts.purchases?.grnWithoutPi ?? 0}.`,
      facts: [
        `PO commitment: ${Math.round(facts.purchases?.poCommitted ?? 0).toLocaleString("en-PK")} PKR`,
        `Direct PI share: ${facts.purchases?.directPiPct ?? 0}%`,
      ],
    };
  }

  if ((q.includes("stock") || q.includes("inventory") || q.includes("low")) && inventoryAllowed) {
    const items = await db.item.findMany({ take: 500 });
    const moves = await db.stockMove.findMany({ take: 5000 });
    const low = items.filter((i) => {
      const qty = moves.filter((m) => m.itemId === i.id).reduce((s, m) => s + m.qty, 0);
      return qty <= i.reorderLevel;
    });
    return {
      answer: low.length ? `${low.length} item(s) are at or below reorder level.` : "No items are below reorder level.",
      facts: low.slice(0, 8).map((i) => i.name),
    };
  }

  if ((q.includes("sale") || q.includes("revenue") || q.includes("today")) && perms.canViewSales) {
    const total = grossPostedSalesTotal(salesWindow);
    return {
      answer: `Gross posted sales this month total ${Math.round(total).toLocaleString("en-PK")} PKR across ${facts.sales?.invoiceCount ?? 0} invoices.`,
      facts: [`FBR backlog (all posted): ${countPostedFbrBacklog(sales)}`],
    };
  }

  if (perms.canViewPurchases && q.includes("spend")) {
    return {
      answer: `Net PI spend this month: ${Math.round(netPurchaseSpend(purchasesWindow)).toLocaleString("en-PK")} PKR.`,
      facts: [],
    };
  }

  return {
    answer: perms.canViewSales || perms.canViewPurchases
      ? "Ask about sales, FBR backlog, purchases, or inventory (if permitted)."
      : "Your role does not include sales or purchase analytics. Request access from your administrator.",
    facts: ["Try: “FBR backlog”", "Try: “Net PI spend”", "Try: “Low stock items”"],
  };
}

