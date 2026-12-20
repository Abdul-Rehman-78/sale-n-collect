import { beforeEach, describe, expect, it, vi } from "vitest";
import { billingDbMockExports, getBillingTestHarness } from "@/lib/collections/whatsapp-billing/testing/hoisted-memory";

const memory = getBillingTestHarness().memory;
const resolveAccountSpy = vi.hoisted(() =>
  vi.fn(async () => ({
    status: "ready" as const,
    source: "own" as const,
    accessToken: "tok",
    phoneNumberId: "1",
    wabaId: "waba-1",
    tenantId: "tenant-a",
  })),
);
const partySendSpy = vi.hoisted(() =>
  vi.fn(async () => ({ ok: true as const, providerMessageId: `wamid.${Math.random().toString(36).slice(2, 8)}` })),
);

vi.mock("@/lib/db", () => billingDbMockExports());
vi.mock("@/lib/company-context", () => ({ resolveCompanyForTenant: async () => ({ name: "Amekit Sales and Collect" }) }));
vi.mock("@/lib/collections/whatsapp-billing/document-pdf", () => ({
  loadBillingDocumentPdf: async () => ({
    ok: true,
    filename: "RCV_Batch.pdf",
    documentLabel: "Payment request",
    content: Buffer.from("%PDF"),
  }),
}));
vi.mock("@/lib/whatsapp/company-connection", () => ({
  resolveCompanyWhatsAppSendingAccount: resolveAccountSpy,
}));
vi.mock("@/lib/whatsapp/meta-message-templates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/whatsapp/meta-message-templates")>();
  return {
    ...actual,
    getMetaTemplateApproval: vi.fn(async () => ({ state: "approved" })),
    getMetaTemplateApprovalForWaba: vi.fn(async () => ({ state: "approved" })),
  };
});
vi.mock("@/lib/collections/whatsapp-billing/party-send", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/collections/whatsapp-billing/party-send")>();
  return {
    ...actual,
    sendBillingPartyDocument: vi.fn(() => partySendSpy()),
  };
});

import { billingTemplate, receivable } from "@/lib/collections/whatsapp-billing/testing/fixtures";
import { KARACHI_CLOCK } from "@/lib/collections/whatsapp-billing/testing/clock";
import {
  moveBillingReceivablesToMonthly,
  sendBillingReminderBatch,
} from "@/lib/collections/whatsapp-billing/service";

describe("WhatsApp Billing batch & CPU performance optimizations", () => {
  beforeEach(() => {
    memory.reset();
    vi.useFakeTimers();
    vi.setSystemTime(KARACHI_CLOCK.defaultNow);
    resolveAccountSpy.mockClear();
    partySendSpy.mockClear();
    delete process.env.WHATSAPP_BILLING_DRY_RUN;
    memory.rows.whatsAppBillingTemplate.push(billingTemplate({ id: "tpl-1", tenantId: "tenant-a" }));
  });

  it("sends a batch of reminders reusing a single pre-resolved WhatsApp account", async () => {
    const ids = ["rcv-1", "rcv-2", "rcv-3", "rcv-4"];
    for (const id of ids) {
      memory.rows.receivable.push(
        receivable(id, {
          referenceNo: `COL-${id}`,
          partyName: `Client ${id}`,
          contactPhone: "+923001234567",
        }),
      );
    }

    const res = await sendBillingReminderBatch(
      ids.map((receivableId) => ({
        tenantId: "tenant-a",
        receivableId,
        templateId: "tpl-1",
        cycleKey: "manual:batch-1",
        trigger: "manual" as const,
        triggeredBy: "Tester",
        createdBy: "user-1",
      })),
    );

    expect(res).toHaveLength(4);
    expect(res.every((item) => item.result.status === "sent")).toBe(true);
    // Account is resolved once for the entire batch instead of once per recipient!
    expect(resolveAccountSpy).toHaveBeenCalledTimes(1);
    expect(partySendSpy).toHaveBeenCalledTimes(4);
  });

  it("moves receivables to monthly in bulk chunked updateManyReturning calls", async () => {
    const ids: string[] = [];
    for (let i = 0; i < 6; i++) {
      const id = `rcv-m-${i}`;
      ids.push(id);
      memory.rows.receivable.push(
        receivable(id, {
          cadence: "once",
          status: "pending",
        }),
      );
    }

    const res = await moveBillingReceivablesToMonthly("tenant-a", ids);
    expect(res.moved).toBe(6);
    expect(memory.rows.receivable.every((r) => r.cadence === "monthly")).toBe(true);
  });
});
