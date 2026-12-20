import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { billingDbMockExports, getBillingTestHarness } from "@/lib/collections/whatsapp-billing/testing/hoisted-memory";

const memory = getBillingTestHarness().memory;

vi.mock("@/lib/db", () => billingDbMockExports());
vi.mock("@/lib/company-context", () => ({ resolveCompanyForTenant: async () => ({ name: "Amekit Sales and Collect" }) }));
vi.mock("@/lib/collections/whatsapp-billing/document-pdf", () => ({
  loadBillingDocumentPdf: async () => ({ ok: true, filename: "RCV.pdf", documentLabel: "Payment request", content: Buffer.from("p") }),
}));
vi.mock("@/lib/collections/whatsapp-billing/party-send", () => ({
  sendBillingPartyDocument: vi.fn(async () => ({ ok: true, providerMessageId: "wamid.x" })),
}));
vi.mock("@/lib/whatsapp/company-connection", () => ({ resolveCompanyWhatsAppSendingAccount: async () => ({ status: "unavailable" }) }));
vi.mock("@/lib/whatsapp/meta-message-templates", () => ({
  getMetaMessageTemplateDefinition: async () => null,
  getMetaMessageTemplateDefinitionForWaba: async () => null,
}));

import { KARACHI_CLOCK } from "@/lib/collections/whatsapp-billing/testing/clock";
import { receivable, billingTemplate } from "@/lib/collections/whatsapp-billing/testing/fixtures";
import { TENANT_A, TENANT_B } from "@/lib/collections/whatsapp-billing/testing/actors";
import * as service from "@/lib/collections/whatsapp-billing/service";

beforeEach(() => {
  memory.reset();
  vi.useFakeTimers();
  vi.setSystemTime(KARACHI_CLOCK.defaultNow);
  memory.rows.whatsAppBillingTemplate.push(billingTemplate());
});

afterEach(() => vi.useRealTimers());

describe("WAB-C eligibility", () => {
  it("WAB-C001 WAB-C007 open receivable appears when balance above 0.005 threshold", async () => {
    memory.rows.receivable = [
      receivable("open", { amountTotal: 150000, amountPaid: 50000, dueDate: "2026-10-22" }),
      receivable("eps", { amountTotal: 100, amountPaid: 99.995 }),
      receivable("pos", { amountTotal: 100, amountPaid: 99.994 }),
    ];
    const result = await service.listBillingWorkspace(TENANT_A, {});
    expect(result.rows.map((r) => r.id).sort()).toEqual(["open", "pos"]);
    expect(result.rows.find((r) => r.id === "open")?.balance).toBe(100000);
  });

  it("WAB-C002 WAB-C003 WAB-C004 WAB-C005 closed deleted and zero balance excluded", async () => {
    memory.rows.receivable = [
      receivable("paid", { status: "paid", amountPaid: 5000 }),
      receivable("wo", { status: "written_off" }),
      receivable("del", { deletedAt: "2026-01-01T00:00:00.000Z" }),
      receivable("zero", { amountPaid: 5000 }),
    ];
    const result = await service.listBillingWorkspace(TENANT_A, {});
    expect(result.rows).toHaveLength(0);
  });

  it("WAB-C012 WAB-C013 WAB-C014 phone problems stay selectable for the composer but are not ready", async () => {
    memory.rows.receivable = [
      receivable("nophone", { contactPhone: "" }),
      receivable("bad", { contactPhone: "0421234567" }),
      receivable("opt", { doNotMessage: true }),
    ];
    const result = await service.listBillingWorkspace(TENANT_A, {});
    expect(result.rows).toHaveLength(3);
    expect(result.rows.find((r) => r.id === "nophone")?.selectable).toBe(true);
    expect(result.rows.find((r) => r.id === "bad")?.selectable).toBe(true);
    expect(result.rows.find((r) => r.id === "opt")?.selectable).toBe(false);
    expect(result.summary.readyCount).toBe(0);
    expect(result.summary.blockedCount).toBe(3);
  });

  it("WAB-C016 WAB-C017 missing due date and due today age zero in Karachi", async () => {
    memory.rows.receivable = [
      receivable("nodue", { dueDate: null }),
      receivable("today", { dueDate: "2026-10-23" }),
    ];
    const result = await service.listBillingWorkspace(TENANT_A, {});
    expect(result.rows.find((r) => r.id === "nodue")?.ageDays).toBe(0);
    expect(result.rows.find((r) => r.id === "today")?.ageDays).toBe(0);
  });

  it("WAB-C018 overdue buckets use Karachi calendar days", async () => {
    memory.rows.receivable = [
      receivable("d1", { dueDate: "2026-10-22" }),
      receivable("d7", { dueDate: "2026-10-16" }),
      receivable("d8", { dueDate: "2026-10-15" }),
    ];
    const result = await service.listBillingWorkspace(TENANT_A, {});
    expect(result.rows.find((r) => r.id === "d1")?.ageDays).toBe(1);
    expect(result.rows.find((r) => r.id === "d7")?.ageDays).toBe(7);
    expect(result.rows.find((r) => r.id === "d8")?.ageDays).toBe(8);
  });

  it("WAB-C020 WAB-C021 WAB-C022 collection invoice precedence void and merged", async () => {
    memory.rows.receivable = [receivable("inv")];
    memory.rows.collectionInvoice = [
      { id: "v", tenantId: TENANT_A, receivableId: "inv", invoiceNo: "VOID-1", status: "void", createdAt: "2026-10-01T00:00:00.000Z", mergedIntoId: null },
      { id: "m", tenantId: TENANT_A, receivableId: "inv", invoiceNo: "MERGED-1", status: "final", createdAt: "2026-10-02T00:00:00.000Z", mergedIntoId: "other" },
      { id: "ok", tenantId: TENANT_A, receivableId: "inv", invoiceNo: "COL-OK", status: "final", createdAt: "2026-10-03T00:00:00.000Z", mergedIntoId: null },
    ];
    let row = (await service.listBillingWorkspace(TENANT_A, {})).rows[0];
    expect(row?.invoiceNo).toBe("COL-OK");
    expect(row?.hasCollectionInvoice).toBe(true);

    memory.rows.collectionInvoice = [];
    memory.requireExplicitInvoices = true;
    row = (await service.listBillingWorkspace(TENANT_A, {})).rows[0];
    expect(row?.invoiceNo).toBe("RCV-inv");
    expect(row?.hasCollectionInvoice).toBe(false);
  });

  it("WAB-C028 tenant scoped invoice resolution", async () => {
    memory.rows.receivable = [receivable("x"), receivable("y", { tenantId: TENANT_B })];
    memory.rows.collectionInvoice = [
      { id: "a", tenantId: TENANT_A, receivableId: "x", invoiceNo: "A-INV", status: "final", createdAt: "2026-10-01T00:00:00.000Z", mergedIntoId: null },
      { id: "b", tenantId: TENANT_B, receivableId: "y", invoiceNo: "B-INV", status: "final", createdAt: "2026-10-01T00:00:00.000Z", mergedIntoId: null },
    ];
    const aRows = await service.listBillingWorkspace(TENANT_A, {});
    expect(aRows.rows[0]?.invoiceNo).toBe("A-INV");
    const bRows = await service.listBillingWorkspace(TENANT_B, {});
    expect(bRows.rows[0]?.invoiceNo).toBe("B-INV");
  });
});

describe("WAB-D KPIs", () => {
  it("WAB-D001 WAB-D004 KPIs use full filtered set not page slice", async () => {
    memory.rows.receivable = [
      ...Array.from({ length: 50 }, (_, i) => receivable(`ok-${i}`)),
      ...Array.from({ length: 10 }, (_, i) => receivable(`bad-${i}`, { doNotMessage: true })),
    ];
    const result = await service.listBillingWorkspace(TENANT_A, { pageSize: 15 });
    expect(result.rows).toHaveLength(15);
    expect(result.summary.readyCount).toBe(50);
    expect(result.summary.blockedCount).toBe(10);
    expect(result.summary.overdueCount).toBe(60);
  });

  it("WAB-D002 outstanding KPI sums amountTotal minus amountPaid", async () => {
    memory.rows.receivable = [
      receivable("a", { amountTotal: 1000, amountPaid: 200 }),
      receivable("b", { amountTotal: 500, amountPaid: 0 }),
    ];
    const result = await service.listBillingWorkspace(TENANT_A, {});
    expect(result.summary.outstanding).toBe(1300);
  });

  it("WAB-D003 overdue-only filter recomputes KPIs on filtered subset", async () => {
    memory.rows.receivable = [
      receivable("old", { dueDate: "2026-09-01" }),
      receivable("future", { dueDate: "2026-12-01" }),
    ];
    const result = await service.listBillingWorkspace(TENANT_A, { overdueOnly: true });
    expect(result.rows).toHaveLength(1);
    expect(result.summary.overdueCount).toBe(1);
    expect(result.summary.readyCount).toBe(1);
  });
});

describe("WAB-E filters search sort", () => {
  it("WAB-E001 WAB-E002 filter AND logic with party type and search", async () => {
    memory.rows.receivable = [
      receivable("a", { partyName: "Alpha Co", partyType: "company" }),
      receivable("b", { partyName: "Beta Co", partyType: "employee" }),
    ];
    const result = await service.listBillingWorkspace(TENANT_A, { partyType: "company", q: "alpha" });
    expect(result.rows.map((r) => r.id)).toEqual(["a"]);
  });

  it("monthly scope keeps paid rows and days until send, and leaves one-time invoices out", async () => {
    memory.rows.receivable = [
      receivable("month-open", { cadence: "monthly", dueDate: "2026-10-28", amountTotal: 8000, amountPaid: 0 }),
      receivable("month-paid", { cadence: "monthly", status: "paid", amountPaid: 5000, dueDate: "2026-10-01" }),
      receivable("once", { cadence: "once", dueDate: "2026-10-28" }),
    ];
    const result = await service.listBillingWorkspace(TENANT_A, {}, "monthly");
    expect(result.rows.map((row) => row.id).sort()).toEqual(["month-open", "month-paid"]);
    expect(result.rows.find((row) => row.id === "month-open")?.dueOffsetDays).toBe(-5);
    expect(result.rows.find((row) => row.id === "month-paid")?.selectable).toBe(false);
    const selected = await service.listBillingSelectionWindow(TENANT_A, {}, { kind: "all" }, "monthly");
    expect(selected.rows.map((row) => row.id)).toEqual(["month-open"]);
    const pending = await service.listBillingWorkspace(TENANT_A, {});
    expect(pending.rows.map((row) => row.id)).toEqual(["once"]);
    expect(pending.summary.outstanding).toBe(5000);
    const pendingSelection = await service.listBillingSelectionWindow(TENANT_A, {}, { kind: "all" });
    expect(pendingSelection.rows.map((row) => row.id)).toEqual(["once"]);
  });

  it("moves selected pending invoices onto Monthly and off Pending cash for this tenant only", async () => {
    memory.rows.receivable = [
      receivable("keep", { cadence: "once", amountTotal: 4000, amountPaid: 0, dueDate: "2026-10-20" }),
      receivable("move-me", { cadence: "once", amountTotal: 9000, amountPaid: 0, dueDate: "2026-10-21" }),
      receivable("other-tenant", { tenantId: TENANT_B, cadence: "once", amountTotal: 3000, amountPaid: 0 }),
      receivable("already", { cadence: "monthly", amountTotal: 2000, amountPaid: 0 }),
    ];
    const moved = await service.moveBillingReceivablesToMonthly(TENANT_A, ["move-me", "other-tenant", "missing", "already"]);
    expect(moved.moved).toBe(1);
    expect(memory.rows.receivable.find((row) => row.id === "move-me")?.cadence).toBe("monthly");
    expect(memory.rows.receivable.find((row) => row.id === "other-tenant")?.cadence).toBe("once");
    expect(memory.rows.receivable.find((row) => row.id === "keep")?.cadence).toBe("once");
    const pending = await service.listBillingWorkspace(TENANT_A, {});
    expect(pending.rows.map((row) => row.id)).toEqual(["keep"]);
    expect(pending.summary.outstanding).toBe(4000);
    const monthly = await service.listBillingWorkspace(TENANT_A, {}, "monthly");
    expect(monthly.rows.map((row) => row.id).sort()).toEqual(["already", "move-me"]);
    const again = await service.moveBillingReceivablesToMonthly(TENANT_A, ["move-me"]);
    expect(again.moved).toBe(0);
    await expect(service.moveBillingReceivablesToMonthly(TENANT_A, ["other-tenant"])).rejects.toThrow("Invoice was not found.");
  });

  it("clears monthly cadence for this tenant only", async () => {
    memory.rows.receivable = [
      receivable("back", { cadence: "monthly" }),
      receivable("stay", { cadence: "monthly" }),
      receivable("other", { tenantId: TENANT_B, cadence: "monthly" }),
    ];
    const cleared = await service.clearBillingReceivableMonthly(TENANT_A, "back");
    expect(cleared.changed).toBe(true);
    expect(memory.rows.receivable.find((row) => row.id === "back")?.cadence).toBe("once");
    expect(memory.rows.receivable.find((row) => row.id === "stay")?.cadence).toBe("monthly");
    expect(memory.rows.receivable.find((row) => row.id === "other")?.cadence).toBe("monthly");
    expect((await service.clearBillingReceivableMonthly(TENANT_A, "back")).changed).toBe(false);
    await expect(service.clearBillingReceivableMonthly(TENANT_A, "other")).rejects.toThrow("Invoice was not found.");
  });

  it("WAB-E003 sort by balance descending", async () => {
    memory.rows.receivable = [
      receivable("low", { amountTotal: 100, amountPaid: 0 }),
      receivable("high", { amountTotal: 9000, amountPaid: 0 }),
    ];
    const result = await service.listBillingWorkspace(TENANT_A, { sort: "balance", dir: "desc" });
    expect(result.rows.map((r) => r.id)).toEqual(["high", "low"]);
  });
});
