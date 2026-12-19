"use server";

import { meterCpu } from "@/lib/cpu-meter";
import { db } from "@/lib/db";
import { buildBusinessReportModel, type BusinessReportModel } from "@/lib/analytics/business-report-model";
import { resolveInsightsPermissions } from "@/lib/analytics/insights-permissions";
import { resolveReportPeriod, type ReportPeriodPreset } from "@/lib/analytics/report-period";
import { getAppSetting, INVOICE_LOGO_KEY } from "@/lib/app-settings";
import { checkAndIncrementBusinessReportAiLimit } from "@/lib/llm/insights/business-report-ai-limit";
import { narrateBusinessReport } from "@/lib/llm/insights/narrate-business-report";
import { buildBusinessReportExcel } from "@/lib/reports/business-report-excel";
import { buildBusinessReportHtml } from "@/lib/reports/business-report-html";
import { renderBusinessReportPdfWithChromium } from "@/lib/reports/business-report-pdf-chromium";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { guardPermission, requireSessionPermissions } from "@/lib/permissions/session-guard";
import { currentTenantId } from "@/lib/tenant-scope";

export type BusinessReportGenerateInput = {
  preset: ReportPeriodPreset;
  fyId?: string | null;
  includeAi?: boolean;
};

async function loadFinancialYears() {
  return db.financialYear.findMany({ orderBy: { startDate: "desc" } });
}

async function guardReportAccess() {
  const { permissions } = await requireSessionPermissions();
  guardPermission("main.ai.view" as PermissionKey, permissions);
  guardPermission("main.ai.report" as PermissionKey, permissions);
  const perms = resolveInsightsPermissions(permissions);
  return perms;
}

export async function listBusinessReportFinancialYears() {
  await guardReportAccess();
  return loadFinancialYears();
}

async function previewBusinessReportImpl(
  input: BusinessReportGenerateInput
): Promise<BusinessReportModel> {
  const perms = await guardReportAccess();
  const years = await loadFinancialYears();
  const period = resolveReportPeriod({
    preset: input.preset,
    fyId: input.fyId,
    financialYears: years,
  });
  return buildBusinessReportModel({ period, perms, financialYears: years });
}

async function buildReportWithOptionalAi(
  input: BusinessReportGenerateInput,
  perms: ReturnType<typeof resolveInsightsPermissions>
) {
  const years = await loadFinancialYears();
  const period = resolveReportPeriod({
    preset: input.preset,
    fyId: input.fyId,
    financialYears: years,
  });

  let aiNarration = null;
  if (input.includeAi) {
    const tenantId = await currentTenantId();
    if (tenantId) {
      const limit = await checkAndIncrementBusinessReportAiLimit();
      if (limit.allowed) {
        const base = await buildBusinessReportModel({
          period,
          perms,
          financialYears: years,
          includeAi: false,
        });
        aiNarration = await narrateBusinessReport(tenantId, base);
      }
    }
  }

  return buildBusinessReportModel({
    period,
    perms,
    financialYears: years,
    includeAi: Boolean(input.includeAi),
    aiNarration,
  });
}

async function generateBusinessReportExcelImpl(
  input: BusinessReportGenerateInput
): Promise<{ base64: string; filename: string }> {
  const perms = await guardReportAccess();
  const model = await buildReportWithOptionalAi(input, perms);
  const buffer = await buildBusinessReportExcel(model);
  const short = model.meta.companyName.replace(/\s+/g, "").slice(0, 24);
  const filename = `${short}_BusinessReport_${model.meta.period.from}_${model.meta.period.to}.xlsx`;
  return { base64: buffer.toString("base64"), filename };
}

export async function generateBusinessReportPdf(
  input: BusinessReportGenerateInput
): Promise<{ base64: string; filename: string }> {
  const perms = await guardReportAccess();
  const model = await buildReportWithOptionalAi(input, perms);
  const logoUrl = await getAppSetting(INVOICE_LOGO_KEY);
  const html = buildBusinessReportHtml(model, logoUrl);
  const pdf = await renderBusinessReportPdfWithChromium(html);
  const short = model.meta.companyName.replace(/\s+/g, "").slice(0, 24);
  const filename = `${short}_BusinessReport_${model.meta.period.from}_${model.meta.period.to}.pdf`;
  return { base64: pdf.toString("base64"), filename };
}

/** Used by PDF API route when session is validated via cookie middleware. */
export async function generateBusinessReportPdfBuffer(
  input: BusinessReportGenerateInput
): Promise<{ buffer: Buffer; filename: string }> {
  const perms = await guardReportAccess();
  const model = await buildReportWithOptionalAi(input, perms);
  const logoUrl = await getAppSetting(INVOICE_LOGO_KEY);
  const html = buildBusinessReportHtml(model, logoUrl);
  const buffer = await renderBusinessReportPdfWithChromium(html);
  const short = model.meta.companyName.replace(/\s+/g, "").slice(0, 24);
  const filename = `${short}_BusinessReport_${model.meta.period.from}_${model.meta.period.to}.pdf`;
  return { buffer, filename };
}

export async function previewBusinessReport(...args: Parameters<typeof previewBusinessReportImpl>): ReturnType<typeof previewBusinessReportImpl> {
  return meterCpu("action:business-report.previewBusinessReport", () => previewBusinessReportImpl(...args));
}

export async function generateBusinessReportExcel(...args: Parameters<typeof generateBusinessReportExcelImpl>): ReturnType<typeof generateBusinessReportExcelImpl> {
  return meterCpu("action:business-report.generateBusinessReportExcel", () => generateBusinessReportExcelImpl(...args));
}
