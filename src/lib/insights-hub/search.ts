import { scoreCommandMatch } from "@/lib/command-palette-intent";
import { INSIGHTS_WIDGET_REGISTRY } from "./registry";
import type { InsightsHubState, InsightsWidgetId } from "./types";

export type InsightsSearchResult = {
  widgetIds: InsightsWidgetId[];
  matchedItemsByWidget: Partial<Record<InsightsWidgetId, string[]>>;
  totalMatches: number;
};

function collectWidgetRecords(
  widgetId: InsightsWidgetId,
  state: InsightsHubState
): string[] {
  const result = state.widgets[widgetId];
  if (!result || result.status !== "ok") return [];

  const records: string[] = [];
  switch (widgetId) {
    case "sales-fbr": {
      const d = result.data as Extract<InsightsHubState["widgets"]["sales-fbr"], { status: "ok" }>["data"];
      for (const c of d.topCustomers) records.push(c.name);
      for (const inv of d.topFailedInvoices) {
        records.push(inv.number, inv.partyName, inv.code, inv.message);
      }
      for (const inv of d.recentInvoices) {
        records.push(inv.number, inv.partyName);
      }
      break;
    }
    case "purchases": {
      const d = result.data as Extract<InsightsHubState["widgets"]["purchases"], { status: "ok" }>["data"];
      for (const v of d.topVendors) records.push(v.name);
      break;
    }
    case "collections": {
      const d = result.data as Extract<InsightsHubState["widgets"]["collections"], { status: "ok" }>["data"];
      for (const r of d.priorityReceivables) {
        records.push(r.partyName, r.referenceNo, r.status);
      }
      for (const a of d.ageing) records.push(a.label);
      break;
    }
    case "bank-rec": {
      const d = result.data as Extract<InsightsHubState["widgets"]["bank-rec"], { status: "ok" }>["data"];
      for (const c of d.dashboard.topClients) records.push(c.name);
      for (const s of d.recentStatements) records.push(s.fileName, s.status);
      break;
    }
    case "whatsapp": {
      const d = result.data as Extract<InsightsHubState["widgets"]["whatsapp"], { status: "ok" }>["data"];
      for (const tpl of d.stats.byTemplate) records.push(tpl.name);
      for (const log of d.recentLogs) {
        records.push(log.partyName, log.invoiceNo, log.templateName, log.phone, log.status, log.error);
      }
      for (const h of d.inbox.handoffPreviews) records.push(h.name, h.recipient, h.preview);
      break;
    }
    case "email": {
      const d = result.data as Extract<InsightsHubState["widgets"]["email"], { status: "ok" }>["data"];
      for (const act of d.recentActivity) {
        records.push(act.subject, act.fromEmail, ...act.toEmails, act.status, act.purpose);
      }
      for (const log of d.recentBillingLogs) {
        records.push(log.partyName, log.invoiceNo, log.email, log.subject, log.status);
      }
      break;
    }
    case "storage": {
      const d = result.data as Extract<InsightsHubState["widgets"]["storage"], { status: "ok" }>["data"];
      if (d.planName) records.push(d.planName);
      for (const t of d.breakdown.topTables) records.push(t.table);
      break;
    }
    case "activity": {
      const d = result.data as Extract<InsightsHubState["widgets"]["activity"], { status: "ok" }>["data"];
      if (d.seats?.planName) records.push(d.seats.planName);
      for (const u of d.topUsers) records.push(u.userName, u.userEmail, u.userRole);
      break;
    }
    case "operations": {
      const d = result.data as Extract<InsightsHubState["widgets"]["operations"], { status: "ok" }>["data"];
      for (const a of d.inventory.alerts) records.push(a.name, a.sku, a.hsCode);
      for (const imp of d.imports.recentPending) records.push(imp.fileName, imp.documentType, imp.status);
      break;
    }
  }
  return records.filter((v) => typeof v === "string" && v.trim().length > 0);
}

/**
 * Access-Control-style cross-domain instant search across widget metadata and live inner records.
 */
export function searchInsightsHub(
  rawQuery: string,
  permittedIds: readonly InsightsWidgetId[],
  state: InsightsHubState
): InsightsSearchResult {
  const q = rawQuery.trim();
  if (!q) {
    return {
      widgetIds: [...permittedIds],
      matchedItemsByWidget: {},
      totalMatches: permittedIds.length,
    };
  }

  const scored: Array<{ id: InsightsWidgetId; score: number }> = [];
  const matchedItemsByWidget: Partial<Record<InsightsWidgetId, string[]>> = {};

  for (const id of permittedIds) {
    const meta = INSIGHTS_WIDGET_REGISTRY[id];
    const records = collectWidgetRecords(id, state);
    const metaScore = scoreCommandMatch(q, meta.title, [meta.shortTitle, meta.subtitle, meta.domain, ...meta.keywords]);

    const itemHits: Array<{ text: string; score: number }> = [];
    const seen = new Set<string>();
    for (const rec of records) {
      const s = scoreCommandMatch(q, rec, []);
      if (s > 0) {
        const key = rec.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          itemHits.push({ text: rec, score: s });
        }
      }
    }
    itemHits.sort((a, b) => b.score - a.score);
    const bestItemScore = itemHits[0]?.score ?? 0;
    const combinedScore = Math.max(metaScore, bestItemScore);

    if (combinedScore > 0) {
      scored.push({ id, score: combinedScore });
      if (itemHits.length > 0) {
        matchedItemsByWidget[id] = itemHits.slice(0, 4).map((i) => i.text);
      }
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return {
    widgetIds: scored.map((s) => s.id),
    matchedItemsByWidget,
    totalMatches: scored.length,
  };
}
