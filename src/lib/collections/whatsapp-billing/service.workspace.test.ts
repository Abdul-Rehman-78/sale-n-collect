import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const memory = vi.hoisted(() => {
  const rows: Record<string, Record<string, unknown>[]> = {};
  const calls: { table: string; kind: "findMany" | "count"; where?: Record<string, unknown>; range?: { from: number; to: number }; returned: number }[] = [];
  function matches(row: Record<string, unknown>, where?: Record<string, unknown>, search?: { columns: string[]; term: string }) {
    for (const [key, value] of Object.entries(where ?? {})) {
      if (value === undefined) continue;
      if (value && typeof value === "object" && !Array.isArray(value)) {
        const filter = value as { in?: unknown[]; notIn?: unknown[]; not?: unknown; contains?: string; notContains?: string; gte?: string | number; lte?: string | number };
        if (filter.in && !filter.in.includes(row[key])) return false;
        if (filter.notIn && filter.notIn.includes(row[key])) return false;
        if ("not" in filter && row[key] === filter.not) return false;
        if (filter.contains !== undefined && !String(row[key] ?? "").toLowerCase().includes(filter.contains.toLowerCase())) return false;
        if (filter.notContains !== undefined && String(row[key] ?? "").toLowerCase().includes(filter.notContains.toLowerCase())) return false;
        if (filter.gte !== undefined && String(row[key] ?? "") < String(filter.gte)) return false;
        if (filter.lte !== undefined && String(row[key] ?? "") > String(filter.lte)) return false;
        continue;
      }
      if (row[key] !== value) return false;
    }
    if (search?.term) {
      const hay = search.columns.map((column) => String(row[column] ?? "")).join(" ").toLowerCase();
      if (!hay.includes(search.term.toLowerCase())) return false;
    }
    return true;
  }
  function ensureFinalInvoices(where?: Record<string, unknown>) {
    const idFilter = where?.receivableId;
    const ids = idFilter && typeof idFilter === "object" && "in" in idFilter ? (idFilter as { in?: unknown[] }).in : undefined;
    if (!Array.isArray(ids)) return;
    const tenantId = where?.tenantId;
    rows.collectionInvoice ??= [];
    const existing = new Set(rows.collectionInvoice.filter((row) => tenantId === undefined || row.tenantId === tenantId).map((row) => row.receivableId));
    for (const id of ids) {
      if (existing.has(id)) continue;
      const receivable = (rows.receivable ?? []).find((row) => row.id === id && (tenantId === undefined || row.tenantId === tenantId));
      if (!receivable) continue;
      rows.collectionInvoice.push({
        id: `synthetic-${String(id)}`,
        tenantId: tenantId ?? receivable.tenantId,
        receivableId: id,
        invoiceNo: String(receivable.referenceNo ?? `COL-${String(id)}`),
        status: "final",
        createdAt: "2026-10-03T00:00:00.000Z",
        mergedIntoId: null,
      });
      existing.add(id);
    }
  }
  const table = (name: string) => ({
    async findMany(opts: { where?: Record<string, unknown>; range?: { from: number; to: number }; take?: number; orderBy?: Record<string, "asc" | "desc">; search?: { columns: string[]; term: string } } = {}) {
      if (name === "collectionInvoice") ensureFinalInvoices(opts.where);
      let found = (rows[name] ?? []).filter((row) => matches(row, opts.where, opts.search));
      const [orderKey, orderDir] = Object.entries(opts.orderBy ?? {})[0] ?? [];
      if (orderKey) {
        found = [...found].sort((left, right) => String(left[orderKey] ?? "").localeCompare(String(right[orderKey] ?? "")) * (orderDir === "desc" ? -1 : 1));
      }
      const result = opts.range ? found.slice(opts.range.from, opts.range.to + 1) : found.slice(0, opts.take);
      calls.push({ table: name, kind: "findMany", where: opts.where, range: opts.range, returned: result.length });
      return result;
    },
    async count(opts: { where?: Record<string, unknown>; search?: { columns: string[]; term: string } } = {}) {
      const found = (rows[name] ?? []).filter((row) => matches(row, opts.where, opts.search));
      calls.push({ table: name, kind: "count", where: opts.where, returned: 0 });
      return found.length;
    },
    async findFirst(opts: { where?: Record<string, unknown> } = {}) { const row = (await this.findMany(opts))[0]; return row ? { ...row } : null; },
    async create({ data }: { data: Record<string, unknown> }) {
      rows[name] ??= [];
      const row = { id: `new-${rows[name].length}`, ...data }; rows[name].push(row); return row;
    },
    async update({ where, data }: { where: { id: string }; data: Record<string, unknown> }) {
      const row = rows[name].find((entry) => entry.id === where.id);
      if (!row) throw new Error("Missing test record");
      Object.assign(row, data); return row;
    },
    async updateManyReturning({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) {
      const matching = rows[name].filter((row) => Object.entries(where).every(([key, value]) => row[key] === value));
      matching.forEach((row) => Object.assign(row, data));
      return matching.map((row) => ({ ...row }));
    },
  });
  return { rows, calls, table };
});

vi.mock("@/lib/db", () => ({ db: Object.fromEntries([
  "receivable", "receivableStatusHistory", "whatsAppBillingTemplate", "whatsAppBillingMessage", "whatsAppBillingAutomation", "collectionInvoice", "auditEvent",
].map((name) => [name, memory.table(name)])) }));
vi.mock("@/lib/company-context", () => ({ resolveCompanyForTenant: async () => ({ name: "Amekit Sales and Collect" }) }));
vi.mock("@/lib/collections/whatsapp-billing/document-pdf", () => ({ loadBillingDocumentPdf: async () => ({ ok: true, filename: "RCV_Noor.pdf", documentLabel: "Payment request", content: Buffer.from("pdf") }) }));
vi.mock("@/lib/collections/whatsapp-billing/party-send", () => ({ sendBillingPartyDocument: async ({ values }: { values: { documentNumber: string } }) =>
  Number(values.documentNumber.replace("RCV-", "")) < 5
    ? { ok: false, error: "Provider rejected", retryable: false }
    : { ok: true, providerMessageId: "mock-message" },
}));
vi.mock("@/lib/whatsapp/company-connection", () => ({ resolveCompanyWhatsAppSendingAccount: async () => ({ status: "unavailable" }) }));
vi.mock("@/lib/whatsapp/meta-message-templates", () => ({ getMetaMessageTemplateDefinition: async () => null, getMetaMessageTemplateDefinitionForWaba: async () => null }));

import * as service from "./service";

function receivable(id: string, overrides: Record<string, unknown> = {}) {
  return { id, tenantId: "tenant-a", referenceNo: `RCV-${id}`, partyName: "Noor", partyType: "company", status: "pending", amountTotal: 5000,
    amountPaid: 0, contactPhone: "03001234567", doNotMessage: false, deletedAt: null, dueDate: "2026-09-25", invoiceDate: "2026-09-01", ...overrides };
}

function automation(overrides: Record<string, unknown> = {}) {
  return { id: "rule", tenantId: "tenant-a", name: "Weekly reminders", frequency: "weekly", weekday: 1, dayOfMonth: 1,
    timeOfDay: "09:00", timezone: "Asia/Karachi", audience: "selected", receivableIds: '["a"]', filtersJson: "{}", templateId: "tpl",
    isActive: true, lastRunAt: null, nextRunAt: "2026-10-19T04:00:00.000Z", ...overrides };
}

beforeEach(() => {
  vi.useFakeTimers(); vi.setSystemTime(new Date("2026-10-23T06:00:00Z"));
  memory.calls.length = 0;
  for (const name of ["receivable", "whatsAppBillingTemplate", "whatsAppBillingMessage", "whatsAppBillingAutomation", "collectionInvoice", "auditEvent"]) memory.rows[name] = [];
  memory.rows.whatsAppBillingTemplate.push({ id: "tpl", tenantId: "tenant-a", name: "Friendly reminder", metaTemplateName: "erp_party_document", body: "", variableKeys: "[]", isDefault: true });
});
afterEach(() => vi.useRealTimers());

function relatedCalls(table: string) {
  return memory.calls.filter((call) => call.table === table && call.kind === "findMany");
}

function queriedIds(call: { where?: Record<string, unknown> }) {
  const filter = call.where?.receivableId as { in?: string[] } | undefined;
  return filter?.in;
}

describe("billing queue data", () => {
  it("summarizes all matches before pagination and caps only bulk selection", async () => {
    memory.rows.receivable = Array.from({ length: 1002 }, (_, i) => receivable(String(i), i === 0 ? { doNotMessage: true } : {}));
    const result = await service.listBillingWorkspace("tenant-a", { pageSize: 15 });
    expect(result.rows).toHaveLength(15);
    expect(result.summary).toEqual({ outstanding: 5010000, readyCount: 1001, overdueCount: 1002, blockedCount: 1 });
    expect(result).not.toHaveProperty("selection");
    const window = await service.listBillingSelectionWindow("tenant-a", { pageSize: 15 }, { kind: "all" });
    expect(window.rows).toHaveLength(1000);
    expect(window.capped).toBe(true);
  });

  it("stamps collection invoices for the filtered set and WhatsApp status for the visible page", async () => {
    memory.rows.receivable = Array.from({ length: 40 }, (_, i) => receivable(String(i), {
      dueDate: new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10),
    }));
    memory.rows.collectionInvoice = memory.rows.receivable.map((row) => ({
      id: `inv-${row.id}`, tenantId: "tenant-a", receivableId: row.id, invoiceNo: `COL-${row.id}`, status: "final",
      createdAt: "2026-09-02T00:00:00.000Z", mergedIntoId: null,
    }));
    memory.rows.whatsAppBillingMessage = memory.rows.receivable.flatMap((row) => [1, 2, 3].map((n) => ({
      id: `msg-${row.id}-${n}`, tenantId: "tenant-a", receivableId: row.id, status: n === 3 ? "read" : "sent",
      sentAt: `2026-09-0${n}T00:00:00.000Z`, createdAt: `2026-09-0${n}T00:00:00.000Z`,
    })));
    memory.calls.length = 0;
    const result = await service.listBillingWorkspace("tenant-a", { pageSize: 15 });
    expect(result.rows).toHaveLength(15);
    expect(result.rows[0]).toMatchObject({ id: "0", invoiceNo: "COL-0", whatsappStatus: "read", hasCollectionInvoice: true });
    const invoiceQueries = relatedCalls("collectionInvoice").map(queriedIds).filter((ids) => ids?.length);
    expect(invoiceQueries.some((ids) => (ids?.length ?? 0) > 15)).toBe(true);
    for (const call of relatedCalls("whatsAppBillingMessage")) {
      expect(queriedIds(call)?.length ?? 0).toBeLessThanOrEqual(15);
    }
  });

  it("matches a collection invoice number without joining every invoice", async () => {
    memory.rows.receivable = [
      receivable("a", { referenceNo: "RCV-A", partyName: "Noor", dueDate: "2026-09-01" }),
      receivable("b", { referenceNo: "RCV-B", partyName: "Other", dueDate: "2026-09-02" }),
    ];
    memory.rows.collectionInvoice = [{
      id: "inv-b", tenantId: "tenant-a", receivableId: "b", invoiceNo: "ZX-999", status: "final",
      createdAt: "2026-09-02T00:00:00.000Z", mergedIntoId: null,
    }];
    const result = await service.listBillingWorkspace("tenant-a", { q: "ZX-999" });
    expect(result.rows.map((row) => row.id)).toEqual(["b"]);
    expect(result.rows[0].invoiceNo).toBe("ZX-999");
    expect(relatedCalls("collectionInvoice").some((call) => {
      const invoiceNo = call.where?.invoiceNo as { contains?: string } | undefined;
      return invoiceNo?.contains === "ZX-999";
    })).toBe(true);
  });

  it("refreshes selected IDs across pages and excludes other tenants, closed and opted-out invoices", async () => {
    memory.rows.receivable = [receivable("late"), receivable("closed", { status: "paid" }), receivable("opt", { doNotMessage: true }), receivable("other", { tenantId: "tenant-b" })];
    const rows = await service.refreshBillingSelection("tenant-a", ["late", "closed", "opt", "other"]);
    expect(rows.map((row) => row.id)).toEqual(["late"]);
  });

  it("pages delivery history and summarizes today without reading every message", async () => {
    const historical = Array.from({ length: 1200 }, (_, i) => ({
      id: `old-${i}`, tenantId: "tenant-a", receivableId: `r-${i}`, status: "sent", partyName: "Old", invoiceNo: `OLD-${i}`,
      phone: "03001234567", balanceAmount: 9000, createdAt: "2020-01-01T00:00:00.000Z", sentAt: "2020-01-01T00:00:00.000Z",
      templateId: "tpl", error: "", triggeredBy: "Old",
    }));
    const today = [
      { id: "sent-today", tenantId: "tenant-a", receivableId: "r-sent", status: "sent", partyName: "Noor", invoiceNo: "COL-1", phone: "03001234567", balanceAmount: 500, createdAt: "2026-10-23T00:30:00.000Z", sentAt: "2026-10-23T02:00:00.000Z", templateId: "tpl", error: "", triggeredBy: "Admin" },
      { id: "delivered-today", tenantId: "tenant-a", receivableId: "r-del", status: "delivered", partyName: "Noor", invoiceNo: "COL-2", phone: "03001234567", balanceAmount: 200, createdAt: "2026-10-23T01:00:00.000Z", sentAt: "2026-10-23T01:00:00.000Z", templateId: "tpl", error: "", triggeredBy: "Admin" },
      { id: "read-today", tenantId: "tenant-a", receivableId: "r-del", status: "read", partyName: "Noor", invoiceNo: "COL-3", phone: "03001234567", balanceAmount: 50, createdAt: "2026-10-23T03:00:00.000Z", sentAt: "2026-10-23T03:00:00.000Z", templateId: "tpl", error: "", triggeredBy: "Admin" },
      { id: "failed-today", tenantId: "tenant-a", receivableId: "r-fail", status: "failed", partyName: "Noor", invoiceNo: "COL-4", phone: "03001234567", balanceAmount: 10, createdAt: "2026-10-23T04:00:00.000Z", sentAt: null, templateId: "tpl", error: "Provider rejected", triggeredBy: "Admin" },
    ];
    memory.rows.whatsAppBillingMessage = [...historical, ...today];
    memory.calls.length = 0;
    const result = await service.listBillingLog("tenant-a", { page: 1, pageSize: 25 });
    expect(result.rows).toHaveLength(25);
    expect(result.total).toBe(historical.length + today.length);
    const stats = await service.billingLogStats("tenant-a", { from: "2026-10-23", to: "2026-10-23" }, new Date("2026-10-23T12:00:00.000Z"));
    expect(stats.summary).toEqual({ total: 4, queued: 0, sent: 1, delivered: 1, read: 1, failed: 1, unreachable: 0, amountReminded: 550 });
    expect(memory.calls.some((call) => call.table === "whatsAppBillingMessage" && call.kind === "count")).toBe(true);
    for (const call of relatedCalls("whatsAppBillingMessage")) expect(call.returned).toBeLessThan(1000);
  });
});

describe("delivery history: recipients not on WhatsApp", () => {
  const message = (id: string, status: string, error: string) => ({
    id, tenantId: "tenant-a", receivableId: `r-${id}`, status, partyName: "Noor", invoiceNo: `COL-${id}`, phone: "03001234567",
    balanceAmount: 10, createdAt: "2026-10-23T04:00:00.000Z", sentAt: null, templateId: "tpl", error, triggeredBy: "Admin",
  });
  const NOT_ON_WA = "This number cannot receive the message: it is not on WhatsApp. (Meta code 131026)";

  it("counts a 131026 failure as not on WhatsApp instead of failed, and keeps it out of retry-all", async () => {
    memory.rows.whatsAppBillingMessage = [message("a", "failed", NOT_ON_WA), message("b", "failed", "Provider rejected"), message("c", "read", "")];
    const stats = await service.billingLogStats("tenant-a", { from: "2026-10-23", to: "2026-10-23" }, new Date("2026-10-23T12:00:00.000Z"));
    expect(stats.summary).toMatchObject({ total: 3, failed: 1, unreachable: 1, read: 1 });
    expect(stats.byTemplate[0]).toMatchObject({ failed: 1, unreachable: 1 });

    const failed = await service.listBillingLog("tenant-a", { status: "failed" });
    expect(failed.rows.map((row) => row.id)).toEqual(["b"]);
    const unreachable = await service.listBillingLog("tenant-a", { status: "unreachable" });
    expect(unreachable.rows.map((row) => [row.id, row.status])).toEqual([["a", "unreachable"]]);
    const all = await service.listBillingLog("tenant-a", {});
    expect(all.rows.find((row) => row.id === "a")?.status).toBe("unreachable");
    expect(all.rows.find((row) => row.id === "b")?.status).toBe("failed");
  });
});

describe("automation updates and continuation", () => {
  it("rejects a fixed audience over 500 instead of saving a truncated rule", async () => {
    await expect(service.saveBillingAutomationRecord("tenant-a", "user", "Admin", {
      name: "Large audience", frequency: "weekly", weekday: 1, dayOfMonth: 1, timeOfDay: "09:00", timezone: "Asia/Karachi",
      audience: "selected", receivableIds: Array.from({ length: 501 }, (_, i) => String(i)), filters: {}, templateId: "tpl", isActive: true,
    })).rejects.toThrow(/500/);
    expect(memory.rows.whatsAppBillingAutomation).toHaveLength(0);
  });

  it("renaming an overdue rule preserves its scheduled run", async () => {
    memory.rows.whatsAppBillingAutomation.push(automation());
    await service.saveBillingAutomationRecord("tenant-a", "user", "Admin", {
      id: "rule", name: "Renamed", frequency: "weekly", weekday: 1, dayOfMonth: 1, timeOfDay: "09:00", timezone: "Asia/Karachi",
      audience: "selected", receivableIds: ["a"], filters: {}, templateId: "tpl", isActive: true,
    });
    expect(memory.rows.whatsAppBillingAutomation[0].nextRunAt).toBe("2026-10-19T04:00:00.000Z");
  });

  it("pausing and resuming preserves the schedule and audience", async () => {
    memory.rows.whatsAppBillingAutomation.push(automation());
    await service.setBillingAutomationActive("tenant-a", "rule", false, "Admin");
    expect(memory.rows.whatsAppBillingAutomation[0]).toMatchObject({ isActive: false, nextRunAt: "2026-10-19T04:00:00.000Z", receivableIds: '["a"]' });
    await service.setBillingAutomationActive("tenant-a", "rule", true, "Admin");
    expect(memory.rows.whatsAppBillingAutomation[0].nextRunAt).toBe("2026-10-19T04:00:00.000Z");
  });

  it("continues past 40 attempted invoices without repeatedly retrying failures or skipping the remaining audience", async () => {
    memory.rows.receivable = Array.from({ length: 45 }, (_, i) => receivable(String(i)));
    memory.rows.whatsAppBillingAutomation.push(automation({ receivableIds: JSON.stringify(memory.rows.receivable.map((row) => row.id)) }));
    const firstPromise = service.runBillingAutomationNow("tenant-a", "rule", "Admin", "user");
    await vi.runAllTimersAsync();
    const first = await firstPromise;
    expect(first).toMatchObject({ sent: 35, failed: 5, incomplete: true });
    expect(memory.rows.whatsAppBillingAutomation[0].nextRunAt).toBe("2026-10-19T04:00:00.000Z");
    const secondPromise = service.runBillingAutomationNow("tenant-a", "rule", "Admin", "user");
    await vi.runAllTimersAsync();
    expect(await secondPromise).toMatchObject({ sent: 5, failed: 0, incomplete: false });
    expect(memory.rows.whatsAppBillingMessage).toHaveLength(45);
    expect(memory.rows.whatsAppBillingMessage.filter((row) => row.status === "failed")).toHaveLength(5);
    expect(memory.rows.whatsAppBillingAutomation[0].nextRunAt).toBe("2026-10-26T04:00:00.000Z");
  });

  it("makes an incomplete manual run due now even when its regular schedule is in the future", async () => {
    memory.rows.receivable = Array.from({ length: 45 }, (_, i) => receivable(String(i)));
    memory.rows.whatsAppBillingAutomation.push(automation({ nextRunAt: "2026-10-26T04:00:00.000Z", receivableIds: JSON.stringify(memory.rows.receivable.map((row) => row.id)) }));
    const run = service.runBillingAutomationNow("tenant-a", "rule", "Admin", "user");
    await vi.runAllTimersAsync(); await run;
    expect(new Date(String(memory.rows.whatsAppBillingAutomation[0].nextRunAt)).getTime()).toBeLessThanOrEqual(Date.now());
  });
});

describe("send-time eligibility and atomic retries", () => {
  const input = { tenantId: "tenant-a", receivableId: "10", templateId: "tpl", cycleKey: "manual:2026-10-23", trigger: "manual" as const, triggeredBy: "Admin", createdBy: "user" };
  it("skips a written-off invoice even when its balance remains positive", async () => {
    memory.rows.receivable.push(receivable("10", { status: "written_off" }));
    expect(await service.sendBillingReminder(input)).toMatchObject({ status: "skipped" });
    expect(memory.rows.whatsAppBillingMessage).toHaveLength(0);
  });
  it("allows only one of two concurrent retries to claim a failed reminder", async () => {
    memory.rows.receivable.push(receivable("10"));
    memory.rows.whatsAppBillingMessage.push({ id: "failed", tenantId: "tenant-a", receivableId: "10", cycleKey: input.cycleKey, status: "failed", templateId: "tpl" });
    const results = await Promise.all([service.sendBillingReminder(input), service.sendBillingReminder(input)]);
    expect(results.map((result) => result.status).sort()).toEqual(["sent", "skipped"]);
  });
  it("also atomically claims failed test messages without a receivable", async () => {
    memory.rows.whatsAppBillingMessage.push({ id: "test-failed", tenantId: "tenant-a", receivableId: null, status: "failed", templateId: "tpl", phone: "03001234567" });
    const results = await Promise.all([service.retryBillingMessage("tenant-a", "test-failed", "Admin", "user"), service.retryBillingMessage("tenant-a", "test-failed", "Admin", "user")]);
    expect(results.map((result) => result.status).sort()).toEqual(["sent", "skipped"]);
  });
  it("previews the same usable invoice and attachment name used for sending", async () => {
    memory.rows.receivable.push(receivable("10"));
    memory.rows.collectionInvoice.push({ id: "merged", tenantId: "tenant-a", receivableId: "10", invoiceNo: "COL-3", status: "final", mergedIntoId: "other" }, { id: "active", tenantId: "tenant-a", receivableId: "10", invoiceNo: "COL-2", status: "final", mergedIntoId: null });
    const preview = await service.previewBillingBody("tenant-a", "10", "tpl");
    expect(preview.documentFileName).toBe("Collection_invoice_COL-2_Noor.pdf");
    expect(preview.documentLabel).toBe("Collection invoice");
    expect(preview.body).toContain("COL-2");
    expect(preview.body).not.toContain("COL-3");
  });
});
