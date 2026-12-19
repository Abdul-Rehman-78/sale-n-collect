"use server";

import { listReceivables } from "@/actions/collections";
import { loadBoardLayout } from "@/actions/collection-board-layout";
import { meterCpu } from "@/lib/cpu-meter";
import { resolveCompanyForSession } from "@/lib/company-context";
import {
  BOARD_EXPORT_PERIODS,
  boardExportFilename,
  buildBoardPdfHtml,
  groupBoardRows,
  resolveBoardExportRange,
  type BoardExportFormat,
  type BoardExportPeriod,
} from "@/lib/collections/board-export";
import { buildReceivablesExcel } from "@/lib/collections/receivables-excel";
import { billingTodayIso } from "@/lib/collections/whatsapp-billing/billing-age";
import { renderHtmlToPdf } from "@/lib/invoice-pdf-chromium";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { guardPermission, requireSessionPermissions } from "@/lib/permissions/session-guard";

export type CollectionBoardExportInput = {
  format: BoardExportFormat;
  period: BoardExportPeriod;
  from?: string;
  to?: string;
  /** Board column keys to include. Omitted or empty means every column. */
  stages?: string[];
};

export type CollectionBoardExportResult =
  | { ok: true; base64: string; filename: string; mime: string; count: number }
  | { ok: false; message: string };

const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

async function exportCollectionBoardImpl(input: CollectionBoardExportInput): Promise<CollectionBoardExportResult> {
  const ctx = await requireSessionPermissions();
  guardPermission("collections.board.view" as PermissionKey, ctx.permissions);

  if (input.format !== "xlsx" && input.format !== "pdf") return { ok: false, message: "Choose Excel or PDF." };
  if (!BOARD_EXPORT_PERIODS.some((p) => p.value === input.period)) return { ok: false, message: "Choose a timeline." };

  const now = new Date();
  const todayIso = billingTodayIso(now);
  const resolved = resolveBoardExportRange(input.period, { from: input.from, to: input.to }, todayIso);
  if (!resolved.ok) return { ok: false, message: resolved.message };

  // Rows, layout and company load together; the list query skips sparklines and totals the export never uses.
  const [{ rows }, layout, company] = await Promise.all([
    listReceivables({}, { includeSparklines: false, includeTotals: false, includeMeta: false, includeSentStatus: true, fresh: true, reason: "export" }),
    loadBoardLayout(),
    resolveCompanyForSession(),
  ]);

  const wanted = input.stages?.length ? new Set(input.stages) : null;
  const groups = groupBoardRows(rows, layout, resolved.range).filter((group) => !wanted || wanted.has(group.key));
  const ordered = [...new Map(groups.flatMap((group) => group.rows.map((row) => [row.id, row]))).values()];
  if (!ordered.length) return { ok: false, message: wanted ? "No receivables in the chosen columns for that timeline." : "No receivables on the board for that timeline." };

  const companyName = company?.name || "Company";
  const generatedAt =
    new Intl.DateTimeFormat("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Asia/Karachi",
    }).format(now) + " PKT";
  const filename = boardExportFilename(input.format, todayIso);

  if (input.format === "pdf") {
    const html = buildBoardPdfHtml(groups, { companyName, timelineLabel: resolved.range.label, generatedAt });
    const pdf = await renderHtmlToPdf(html, { margin: "12mm" });
    return { ok: true, base64: pdf.toString("base64"), filename, mime: "application/pdf", count: ordered.length };
  }

  const buffer = await buildReceivablesExcel(ordered, {
    companyName,
    scope: "all",
    filter: {},
    generatedAt,
    title: "Collection Board",
    stageSheets: groups.map((g) => ({
      label: g.label,
      rows: g.rows,
      scopeLabel: `${resolved.range.label} · ${g.rows.length} record${g.rows.length === 1 ? "" : "s"} (by invoice date)`,
    })),
    scopeLabel: `${resolved.range.label} · ${ordered.length} record${ordered.length === 1 ? "" : "s"} (by invoice date)`,
    filterLabel: wanted ? `Columns: ${groups.map((g) => g.label).join(", ")}` : "Columns: all columns shown on the board",
    summary: groups.map((g) => ({ label: g.label, count: g.rows.length, amount: g.amount, paid: g.paid, outstanding: g.outstanding })),
  });
  return { ok: true, base64: buffer.toString("base64"), filename, mime: XLSX_MIME, count: ordered.length };
}

export async function exportCollectionBoard(input: CollectionBoardExportInput): Promise<CollectionBoardExportResult> {
  try {
    return await meterCpu("action:collections.exportBoard", () => exportCollectionBoardImpl(input));
  } catch (error) {
    console.error("[collections] board export failed", error);
    return { ok: false, message: "Could not export the board. Please try again." };
  }
}
