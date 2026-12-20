import { beforeEach, describe, expect, it, vi } from "vitest";
import { billingDbMockExports, getBillingTestHarness } from "@/lib/collections/whatsapp-billing/testing/hoisted-memory";

const memory = getBillingTestHarness().memory;
const partySend = vi.hoisted(() => vi.fn(async (_args?: { values?: { noticeType?: string } }) => ({ ok: true, providerMessageId: "wamid.send" })));

vi.mock("@/lib/db", () => billingDbMockExports());
vi.mock("@/lib/company-context", () => ({ resolveCompanyForTenant: async () => ({ name: "Amekit Sales and Collect" }) }));
vi.mock("@/lib/collections/whatsapp-billing/document-pdf", () => ({
  loadBillingDocumentPdf: async () => ({
    ok: true,
    filename: "RCV_Noor.pdf",
    documentLabel: "Payment request",
    content: Buffer.from("%PDF"),
  }),
}));
vi.mock("@/lib/whatsapp/company-connection", () => ({
  resolveCompanyWhatsAppSendingAccount: async () => ({
    status: "ready",
    source: "own",
    accessToken: "tok",
    phoneNumberId: "1",
    wabaId: "2",
    tenantId: "tenant-a",
  }),
}));
vi.mock("@/lib/whatsapp/meta-message-templates", () => ({
  getMetaTemplateApproval: vi.fn(async () => ({ state: "approved" })),
  getMetaTemplateApprovalForWaba: vi.fn(async () => ({ state: "approved" })),
}));
vi.mock("@/lib/collections/whatsapp-billing/party-send", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/collections/whatsapp-billing/party-send")>();
  return {
    ...actual,
    sendBillingPartyDocument: vi.fn((args: Parameters<typeof actual.sendBillingPartyDocument>[0]) => {
      if (process.env.WHATSAPP_BILLING_DRY_RUN === "true") {
        return actual.sendBillingPartyDocument(args);
      }
      return partySend(args);
    }),
  };
});

import { billingTemplate, receivable } from "@/lib/collections/whatsapp-billing/testing/fixtures";
import { KARACHI_CLOCK } from "@/lib/collections/whatsapp-billing/testing/clock";
import { manualCycleKey } from "@/lib/collections/whatsapp-billing/schedule";
import * as service from "@/lib/collections/whatsapp-billing/service";

beforeEach(() => {
  memory.reset();
  vi.useFakeTimers();
  vi.setSystemTime(KARACHI_CLOCK.defaultNow);
  partySend.mockClear();
  delete process.env.WHATSAPP_BILLING_DRY_RUN;
  memory.rows.whatsAppBillingTemplate.push(billingTemplate());
  memory.rows.receivable.push(receivable("rcv"));
});

describe("WAB-F/G/H/I/J send oracles", () => {
  it("WAB-F003 selection window caps at 1000 rows", async () => {
    memory.rows.receivable = Array.from({ length: 1002 }, (_, i) => receivable(String(i)));
    const window = await service.listBillingSelectionWindow("tenant-a", { pageSize: 15 }, { kind: "all" });
    expect(window.rows).toHaveLength(1000);
    expect(window.capped).toBe(true);
  });

  it("WAB-H001 WAB-H002 skips opt-out closed and invalid phone without Meta post", async () => {
    memory.rows.receivable = [
      receivable("opt", { doNotMessage: true }),
      receivable("paid", { status: "paid", amountPaid: 5000 }),
      receivable("bad", { contactPhone: "123" }),
    ];
    for (const id of ["opt", "paid", "bad"]) {
      const result = await service.sendBillingReminder({
        tenantId: "tenant-a",
        receivableId: id,
        templateId: "tpl-friendly",
        cycleKey: manualCycleKey(new Date()),
        trigger: "manual",
        triggeredBy: "Admin",
        createdBy: "u1",
      });
      expect(result.status).toBe("skipped");
    }
    expect(partySend).not.toHaveBeenCalled();
    expect(memory.rows.whatsAppBillingMessage).toHaveLength(0);
  });

  it("WAB-H003 one Meta post per manual cycle duplicate send skipped", async () => {
    const input = {
      tenantId: "tenant-a",
      receivableId: "rcv",
      templateId: "tpl-friendly",
      cycleKey: manualCycleKey(new Date()),
      trigger: "manual" as const,
      triggeredBy: "Admin",
      createdBy: "u1",
    };
    expect((await service.sendBillingReminder(input)).status).toBe("sent");
    expect((await service.sendBillingReminder(input)).status).toBe("skipped");
    expect(partySend).toHaveBeenCalledTimes(1);
    expect(memory.rows.whatsAppBillingMessage).toHaveLength(1);
  });

  it("WAB-H004 parallel sendBillingReminder shares one cycle and one outbound post", async () => {
    const input = {
      tenantId: "tenant-a",
      receivableId: "rcv",
      templateId: "tpl-friendly",
      cycleKey: manualCycleKey(new Date()),
      trigger: "manual" as const,
      triggeredBy: "Admin",
      createdBy: "u1",
    };
    const results = await Promise.all([service.sendBillingReminder(input), service.sendBillingReminder(input)]);
    expect(results.map((r) => r.status).sort()).toEqual(["sent", "skipped"]);
    expect(partySend).toHaveBeenCalledTimes(1);
  });

  it("WAB-I001 WHATSAPP_BILLING_DRY_RUN skips party send transport", async () => {
    process.env.WHATSAPP_BILLING_DRY_RUN = "true";
    const result = await service.sendBillingReminder({
      tenantId: "tenant-a",
      receivableId: "rcv",
      templateId: "tpl-friendly",
      cycleKey: manualCycleKey(new Date()),
      trigger: "manual",
      triggeredBy: "Admin",
      createdBy: "u1",
    });
    expect(result.status).toBe("sent");
    expect(partySend).not.toHaveBeenCalled();
  });

  it("WAB-J001 erp_party_document payload uses notice_type named parameters", async () => {
    delete process.env.WHATSAPP_BILLING_DRY_RUN;
    await service.sendBillingReminder({
      tenantId: "tenant-a",
      receivableId: "rcv",
      templateId: "tpl-friendly",
      cycleKey: manualCycleKey(new Date()),
      trigger: "manual",
      triggeredBy: "Admin",
      createdBy: "u1",
    });
    expect(partySend).toHaveBeenCalledTimes(1);
    const call = partySend.mock.calls[0]?.[0] as { values?: { noticeType?: string } };
    expect(call.values?.noticeType).toBe("Friendly reminder");
  });
});
