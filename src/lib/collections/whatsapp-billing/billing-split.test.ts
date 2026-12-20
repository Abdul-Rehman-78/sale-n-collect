import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { billingDbMockExports, getBillingTestHarness } from "@/lib/collections/whatsapp-billing/testing/hoisted-memory";

const memory = getBillingTestHarness().memory;
const partySend = vi.hoisted(() => vi.fn(async () => ({ ok: true, providerMessageId: "wamid.x" })));

vi.mock("@/lib/db", () => billingDbMockExports());
vi.mock("@/lib/company-context", () => ({ resolveCompanyForTenant: async () => ({ name: "Amekit Sales and Collect" }) }));
vi.mock("@/lib/collections/whatsapp-billing/document-pdf", () => ({
  loadBillingDocumentPdf: async () => ({ ok: true, filename: "RCV.pdf", documentLabel: "Collection invoice", content: Buffer.from("p") }),
}));
vi.mock("@/lib/collections/whatsapp-billing/party-send", () => ({
  sendBillingPartyDocument: partySend,
}));
vi.mock("@/lib/whatsapp/company-connection", () => ({ resolveCompanyWhatsAppSendingAccount: async () => ({ status: "unavailable" }) }));
vi.mock("@/lib/whatsapp/meta-message-templates", () => ({
  getMetaMessageTemplateDefinition: async () => null,
  getMetaMessageTemplateDefinitionForWaba: async () => null,
}));

import { KARACHI_CLOCK } from "@/lib/collections/whatsapp-billing/testing/clock";
import { receivable, billingTemplate } from "@/lib/collections/whatsapp-billing/testing/fixtures";
import { TENANT_A } from "@/lib/collections/whatsapp-billing/testing/actors";
import { manualCycleKey } from "@/lib/collections/whatsapp-billing/schedule";
import * as service from "@/lib/collections/whatsapp-billing/service";

const GENERATE = "Generate the collection invoice on Pending Cash List first.";

function source(path: string) {
  return readFileSync(join(process.cwd(), path), "utf8");
}

beforeEach(() => {
  memory.reset();
  memory.requireExplicitInvoices = true;
  partySend.mockClear();
  vi.useFakeTimers();
  vi.setSystemTime(KARACHI_CLOCK.defaultNow);
  memory.rows.whatsAppBillingTemplate.push(billingTemplate());
});

afterEach(() => vi.useRealTimers());

describe("WhatsApp billing invoice gate", () => {
  it("keeps a one-off row selectable without an invoice; sending generates it", async () => {
    memory.rows.receivable = [
      receivable("open", { amountTotal: 4000 }),
      receivable("opt", { doNotMessage: true, amountTotal: 500 }),
      receivable("month", { cadence: "monthly", amountTotal: 2500 }),
    ];
    const pending = await service.listBillingWorkspace(TENANT_A, {});
    const open = pending.rows.find((row) => row.id === "open");
    expect(open?.hasCollectionInvoice).toBe(false);
    expect(open?.selectable).toBe(true);
    expect(pending.summary.readyCount).toBe(1);
    expect(pending.summary.blockedCount).toBe(1);
    expect(pending.monthlyBridge).toEqual({ count: 1, outstanding: 2500 });
    const selected = await service.listBillingSelectionWindow(TENANT_A, {}, { kind: "all" });
    expect(selected.rows.map((row) => row.id)).toEqual(["open"]);

    memory.rows.collectionInvoice.push({
      id: "inv-open",
      tenantId: TENANT_A,
      receivableId: "open",
      invoiceNo: "COL-OPEN",
      status: "final",
      createdAt: "2026-10-03T00:00:00.000Z",
      mergedIntoId: null,
    });
    const ready = await service.listBillingWorkspace(TENANT_A, {});
    expect(ready.rows.find((row) => row.id === "open")).toMatchObject({ selectable: true, hasCollectionInvoice: true, invoiceNo: "COL-OPEN" });
    expect(ready.summary.readyCount).toBe(1);
    expect(ready.summary.blockedCount).toBe(1);
  });

  it("skips a reminder when the collection invoice has not been generated", async () => {
    memory.rows.receivable = [receivable("open")];
    const result = await service.sendBillingReminder({
      tenantId: TENANT_A,
      receivableId: "open",
      templateId: "tpl-friendly",
      cycleKey: manualCycleKey(KARACHI_CLOCK.defaultNow),
      trigger: "manual",
      triggeredBy: "Admin",
      createdBy: "user",
    });
    expect(result).toEqual({ status: "skipped", error: GENERATE });
    expect(partySend).not.toHaveBeenCalled();
    expect(memory.rows.whatsAppBillingMessage).toHaveLength(0);
  });

  it("still skips opted-out and missing-phone rows before the invoice check", async () => {
    memory.rows.receivable = [
      receivable("opt", { doNotMessage: true }),
      receivable("blank", { contactPhone: "" }),
    ];
    expect(await service.sendBillingReminder({
      tenantId: TENANT_A, receivableId: "opt", templateId: "tpl-friendly", cycleKey: "manual:2026-10-23", trigger: "manual", triggeredBy: "Admin", createdBy: "user",
    })).toMatchObject({ status: "skipped", error: "This party opted out." });
    expect(await service.sendBillingReminder({
      tenantId: TENANT_A, receivableId: "blank", templateId: "tpl-friendly", cycleKey: "manual:2026-10-23", trigger: "manual", triggeredBy: "Admin", createdBy: "user",
    })).toMatchObject({ status: "skipped", error: "Phone number is missing." });
    expect(partySend).not.toHaveBeenCalled();
  });
});

describe("WhatsApp remind target", () => {
  it("opens the composer target or reports why the reminder is blocked", async () => {
    memory.rows.receivable = [
      receivable("open"),
      receivable("month", { cadence: "monthly" }),
      receivable("opt", { doNotMessage: true }),
      receivable("blank", { contactPhone: "" }),
      receivable("bad", { contactPhone: "0211111111" }),
      receivable("paid", { status: "paid", amountPaid: 5000 }),
    ];
    expect(await service.billingRemindTarget(TENANT_A, "missing")).toEqual({ ok: false, tab: "pending", reason: "Invoice was not found." });
    expect(await service.billingRemindTarget(TENANT_A, "paid")).toEqual({ ok: false, tab: "pending", reason: "Nothing left to collect." });
    expect(await service.billingRemindTarget(TENANT_A, "opt")).toEqual({ ok: false, tab: "pending", reason: "This party opted out." });
    // No invoice yet is not a block any more: the composer sends and generates it.
    expect(await service.billingRemindTarget(TENANT_A, "open")).toMatchObject({ ok: true, row: { id: "open", hasCollectionInvoice: false } });

    memory.rows.collectionInvoice.push({
      id: "inv-open", tenantId: TENANT_A, receivableId: "open", invoiceNo: "COL-OPEN", status: "final", createdAt: "2026-10-03T00:00:00.000Z", mergedIntoId: null,
    });
    const ready = await service.billingRemindTarget(TENANT_A, "open");
    expect(ready.ok).toBe(true);
    if (ready.ok) expect(ready).toMatchObject({ tab: "pending", row: { id: "open", invoiceNo: "COL-OPEN" } });

    // Missing or invalid numbers no longer block the remind target: the composer asks for the number.
    memory.rows.collectionInvoice.push(
      { id: "inv-blank", tenantId: TENANT_A, receivableId: "blank", invoiceNo: "COL-BLANK", status: "final", createdAt: "2026-10-03T00:00:00.000Z", mergedIntoId: null },
      { id: "inv-bad", tenantId: TENANT_A, receivableId: "bad", invoiceNo: "COL-BAD", status: "final", createdAt: "2026-10-03T00:00:00.000Z", mergedIntoId: null },
    );
    expect(await service.billingRemindTarget(TENANT_A, "blank")).toMatchObject({ ok: true, row: { id: "blank", invoiceNo: "COL-BLANK" } });
    expect(await service.billingRemindTarget(TENANT_A, "bad")).toMatchObject({ ok: true, row: { id: "bad", invoiceNo: "COL-BAD" } });

    memory.rows.whatsAppBillingMessage.push({
      id: "sent-today", tenantId: TENANT_A, receivableId: "open", cycleKey: manualCycleKey(KARACHI_CLOCK.defaultNow), status: "sent",
    });
    expect(await service.billingRemindTarget(TENANT_A, "open")).toEqual({ ok: false, tab: "pending", reason: "Already reminded today." });
  });
});

describe("WhatsApp billing page split", () => {
  it("keeps reminders on this page and payments on the ledger", () => {
    const queue = source("src/components/collections/whatsapp-billing/pending-queue.tsx");
    expect(queue).toContain("One-off invoices");
    expect(queue).toContain("Search monthly invoices");
    expect(queue).toContain("Invoice is made on send");
    expect(queue).toContain("Open receivable");
    expect(queue).toContain("/collections/receivables?receivableId=");
    expect(queue).not.toContain("recordWhatsAppBillingPayment");
    expect(queue).not.toContain("ConfirmPaymentDialog");
    expect(queue).not.toContain('label: "Paid"');
    expect(queue).not.toContain('label: "Fully paid"');
    const workspace = source("src/components/collections/whatsapp-billing-workspace.tsx");
    expect(workspace).toContain('label: "To remind"');
    expect(workspace).toContain('short: "Remind"');
    expect(workspace).toContain("prepareWhatsAppBillingRemind");
    expect(workspace).toContain("setComposing(true)");
    expect(workspace).toContain("You can't send WhatsApp reminders.");
    expect(workspace).not.toContain("canRecordPayment");
    expect(workspace).not.toContain("AutomationsPanel");
  });
});
