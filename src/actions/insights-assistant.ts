"use server";

import { meterCpu } from "@/lib/cpu-meter";
import type { DocumentListRow } from "@/actions/documents";
import { getDocumentByRoute, listDocumentRows as fetchDocumentListRows } from "@/actions/documents";
import {
  extractDocumentNumberFromQuestion,
  inferDocumentTypeFromNumber,
} from "@/lib/assistant/extract-document-ref";
import { resolveErpPageFromPath } from "@/lib/assistant/erp-page-context";
import type { DocumentWithRelations } from "@/types/database";
import type { DashboardPeriod } from "@/lib/dashboard-metrics";
import { resolveInsightsPermissions, type InsightsTab } from "@/lib/analytics/insights-permissions";
import { documentViewKey } from "@/lib/permissions/document-actions";
import {
  fbrLogLookbackIso,
  loadFbrLogsForInvoices,
  loadInsightsDocumentBundle,
  pickFailedSaleInvoiceIds,
} from "@/lib/analytics/queries";
import type { InsightsAssistantResponse } from "@/lib/llm/insights/insights-assistant-types";
import {
  firstInsightsRequestError,
  insightsAssistantRequestSchema,
} from "@/lib/llm/insights/insights-assistant-input";
import {
  consumeInsightsAssistantLimit,
  readInsightsAssistantLimit,
} from "@/lib/llm/insights/insights-assistant-limit";
import { routeInsightsAssistantQuestion } from "@/lib/llm/insights/route-insights-assistant";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { guardPermission, requireSessionPermissions } from "@/lib/permissions/session-guard";
import { currentTenantId } from "@/lib/tenant-scope";

export type AskInsightsAssistantInput = {
  question: string;
  period: DashboardPeriod;
  tab?: InsightsTab | null;
  pagePath?: string;
};

export type AskInsightsAssistantResult =
  | { ok: true; data: InsightsAssistantResponse }
  | { ok: false; error: string; remainingQuestions?: number };

async function askInsightsAssistantImpl(
  input: AskInsightsAssistantInput
): Promise<AskInsightsAssistantResult> {
  const { permissions } = await requireSessionPermissions();
  guardPermission("main.ai.ask" as PermissionKey, permissions);

  // Validate before the quota gate and before any LLM or database work, so bad input costs nothing.
  const parsed = insightsAssistantRequestSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: firstInsightsRequestError(parsed.error.issues) };
  }
  const { question, period, tab, pagePath } = parsed.data;

  const perms = resolveInsightsPermissions(permissions);
  const page = resolveErpPageFromPath(pagePath ?? "/");

  // Read-only gate: the quota is only charged once the question produces an answer.
  const gate = await readInsightsAssistantLimit();
  if (!gate.allowed) {
    return {
      ok: false,
      error: "Daily Insights assistant limit reached for this company. Try again tomorrow.",
      remainingQuestions: 0,
    };
  }

  let documentListRows: DocumentListRow[] | undefined;
  if (page.documentType) {
    try {
      guardPermission(documentViewKey(page.documentType) as PermissionKey, permissions);
      documentListRows = await fetchDocumentListRows(page.documentType);
    } catch {
      documentListRows = undefined;
    }
  }

  let documentDetail: DocumentWithRelations | null = null;
  const docNumber = extractDocumentNumberFromQuestion(question);
  if (docNumber) {
    const docType = page.documentType ?? inferDocumentTypeFromNumber(docNumber);
    try {
      documentDetail = (await getDocumentByRoute(docType, docNumber)) as DocumentWithRelations | null;
    } catch {
      documentDetail = null;
    }
  }

  const { sales, purchases, parties, imports } = await loadInsightsDocumentBundle();
  const failedIds = pickFailedSaleInvoiceIds(sales);
  const fbrLogs = await loadFbrLogsForInvoices(failedIds, fbrLogLookbackIso(90));
  const tenantId = await currentTenantId();

  const ctx = {
    period,
    perms,
    sales,
    purchases,
    parties,
    imports,
    fbrLogs,
    page,
    documentListRows,
    documentDetail,
  };

  const data = await routeInsightsAssistantQuestion({
    tenantId,
    question,
    tab,
    remainingQuestions: gate.remaining,
    ctx,
    beforeExecutePlan: async (plan) => {
      for (const step of plan) {
        if (step.tool !== "get_document_detail") continue;
        const num =
          typeof step.args?.number === "string"
            ? step.args.number.trim().toUpperCase()
            : docNumber;
        if (!num) continue;
        const docType = page.documentType ?? inferDocumentTypeFromNumber(num);
        try {
          ctx.documentDetail = (await getDocumentByRoute(
            docType,
            num
          )) as DocumentWithRelations | null;
        } catch {
          ctx.documentDetail = null;
        }
      }
    },
  });

  let remainingQuestions = gate.remaining;
  if ((data.outcome ?? "answer") === "answer") {
    remainingQuestions = (await consumeInsightsAssistantLimit()).remaining;
  }

  return { ok: true, data: { ...data, remainingQuestions } };
}

export async function askInsightsAssistant(...args: Parameters<typeof askInsightsAssistantImpl>): ReturnType<typeof askInsightsAssistantImpl> {
  return meterCpu("action:insights-assistant.askInsightsAssistant", () => askInsightsAssistantImpl(...args));
}
