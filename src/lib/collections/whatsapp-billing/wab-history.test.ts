import { beforeEach, describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";
import { billingDbMockExports, getBillingTestHarness } from "@/lib/collections/whatsapp-billing/testing/hoisted-memory";

const memory = getBillingTestHarness().memory;

vi.mock("@/lib/db", () => billingDbMockExports());

import { KARACHI_CLOCK } from "@/lib/collections/whatsapp-billing/testing/clock";
import * as service from "@/lib/collections/whatsapp-billing/service";
import { POST as billingWebhookPost } from "@/app/api/whatsapp/billing-webhook/route";

beforeEach(() => {
  memory.reset();
  vi.useFakeTimers();
  vi.setSystemTime(KARACHI_CLOCK.defaultNow);
  delete process.env.WHATSAPP_APP_SECRET;
});

describe("WAB-Q/R/S/T history and webhook", () => {
  it("WAB-Q001 WAB-Q002 today metrics in Asia/Karachi window", async () => {
    memory.rows.whatsAppBillingMessage = [
      {
        id: "1",
        tenantId: "tenant-a",
        receivableId: "r1",
        status: "sent",
        partyName: "N",
        invoiceNo: "I1",
        phone: "923001234567",
        balanceAmount: 500,
        createdAt: "2026-10-23T01:00:00.000Z",
        sentAt: "2026-10-23T02:00:00.000Z",
        templateId: "tpl",
        error: "",
        triggeredBy: "Admin",
      },
    ];
    const stats = await service.billingLogStats("tenant-a", { from: "2026-10-23", to: "2026-10-23" }, new Date("2026-10-23T12:00:00.000Z"));
    expect(stats.summary.sent + stats.summary.delivered + stats.summary.read).toBe(1);
    expect(stats.summary.amountReminded).toBe(500);
  });

  it("WAB-R001 CSV export caps at 5000 rows", async () => {
    memory.rows.whatsAppBillingMessage = Array.from({ length: 5001 }, (_, i) => ({
      id: `m-${i}`,
      tenantId: "tenant-a",
      receivableId: `r-${i}`,
      status: "sent",
      partyName: "N",
      invoiceNo: `I-${i}`,
      phone: "923001234567",
      balanceAmount: 1,
      createdAt: "2020-01-01T00:00:00.000Z",
      sentAt: "2020-01-01T00:00:00.000Z",
      templateId: "tpl",
      error: "",
      triggeredBy: "Admin",
    }));
    const log = await service.listBillingLog("tenant-a", { exportAll: true });
    expect(log.rows.length).toBeLessThanOrEqual(5000);
  });

  it("WAB-T003 WAB-T004 signed webhook updates status monotonically", async () => {
    process.env.WHATSAPP_APP_SECRET = "test-secret";
    memory.rows.whatsAppBillingMessage.push({
      id: "msg",
      tenantId: "tenant-a",
      receivableId: "r1",
      status: "sent",
      providerMessageId: "wamid.abc",
      templateId: "tpl",
      cycleKey: "manual:2026-10-23",
      phone: "923001234567",
      partyName: "N",
      invoiceNo: "I",
      balanceAmount: 1,
      createdAt: "2026-10-23T00:00:00.000Z",
      sentAt: "2026-10-23T00:00:00.000Z",
      error: "",
      triggeredBy: "Admin",
    });
    const body = JSON.stringify({
      entry: [{ changes: [{ value: { statuses: [{ id: "wamid.abc", status: "delivered", timestamp: "1761200000" }] } }] }],
    });
    const sig = `sha256=${createHmac("sha256", "test-secret").update(body).digest("hex")}`;
    const res = await billingWebhookPost(
      new Request("http://localhost/api/whatsapp/billing-webhook", {
        method: "POST",
        headers: { "x-hub-signature-256": sig, "Content-Type": "application/json" },
        body,
      }),
    );
    expect(res.status).toBe(200);
    expect(memory.rows.whatsAppBillingMessage[0]?.status).toBe("delivered");

    const downgradeBody = JSON.stringify({
      entry: [{ changes: [{ value: { statuses: [{ id: "wamid.abc", status: "sent", timestamp: "1761200001" }] } }] }],
    });
    const sig2 = `sha256=${createHmac("sha256", "test-secret").update(downgradeBody).digest("hex")}`;
    await billingWebhookPost(
      new Request("http://localhost/api/whatsapp/billing-webhook", {
        method: "POST",
        headers: { "x-hub-signature-256": sig2, "Content-Type": "application/json" },
        body: downgradeBody,
      }),
    );
    expect(memory.rows.whatsAppBillingMessage[0]?.status).toBe("delivered");
  });

  it("WH-005 unsigned webhook is rejected when WHATSAPP_APP_SECRET is unset", async () => {
    delete process.env.WHATSAPP_APP_SECRET;
    memory.rows.whatsAppBillingMessage = [{
      id: "open", tenantId: "tenant-a", providerMessageId: "wamid.open", status: "sent", error: "",
    }];
    const body = JSON.stringify({
      entry: [{ changes: [{ value: { statuses: [{ id: "wamid.open", status: "read", timestamp: "1761200000" }] } }] }],
    });
    const res = await billingWebhookPost(
      new Request("http://localhost/api/whatsapp/billing-webhook", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
      }),
    );
    expect(res.status).toBe(403);
    expect(memory.rows.whatsAppBillingMessage[0]?.status).toBe("sent");
  });
});
