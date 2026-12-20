import { beforeEach, describe, expect, it, vi } from "vitest";
import { billingDbMockExports, getBillingTestHarness } from "@/lib/collections/whatsapp-billing/testing/hoisted-memory";

const sends = vi.hoisted(() => ({ count: 0, providerMessageId: "wamid.test" }));
const memory = getBillingTestHarness().memory;

vi.mock("@/lib/db", () => billingDbMockExports());
vi.mock("@/lib/company-context", () => ({ resolveCompanyForTenant: async () => ({ name: "Amekit Sales and Collect" }) }));
vi.mock("@/lib/collections/whatsapp-billing/document-pdf", () => ({
  loadBillingDocumentPdf: async () => {
    const { getBillingTestHarness: harness } = await import("@/lib/collections/whatsapp-billing/testing/hoisted-memory");
    if (process.env.SQA_OPT_OUT === "1") {
      const row = harness().memory.rows.receivable[0];
      if (row) row.doNotMessage = true;
    }
    if (process.env.SQA_SHIFT_SCHEDULE === "1") {
      const rule = harness().memory.rows.whatsAppBillingAutomation[0];
      if (rule) rule.nextRunAt = "2099-01-01T00:00:00.000Z";
    }
    return { ok: true, filename: "RCV_safe.pdf", documentLabel: "Payment request", content: Buffer.from("pdf") };
  },
}));
vi.mock("@/lib/collections/whatsapp-billing/party-send", () => ({
  sendBillingPartyDocument: async () => {
    sends.count += 1;
    return { ok: true, providerMessageId: sends.providerMessageId };
  },
}));

import { db } from "@/lib/db";
import { billingCsvCell } from "@/lib/collections/whatsapp-billing/csv";
import { billingDryRunActive, providerTransportFailure, sendWithBackoff } from "@/lib/collections/whatsapp-billing/provider";
import { KARACHI_CLOCK } from "@/lib/collections/whatsapp-billing/testing/clock";
import {
  applyBillingStatusUpdate,
  clearPendingBillingReceipts,
  billingLogStats,
  listBillingWorkspace,
  runBillingAutomationNow,
  sendBillingReminder,
} from "@/lib/collections/whatsapp-billing/service";
import { GET as webhookGet, POST as webhookPost } from "@/app/api/whatsapp/billing-webhook/route";
import { existsSync } from "node:fs";

const sendInput = {
  tenantId: "tenant-a",
  receivableId: "r1",
  templateId: "tpl",
  cycleKey: "manual:2026-10-23",
  trigger: "manual" as const,
  triggeredBy: "Admin",
  createdBy: "user",
};

function receivable(id = "r1") {
  return {
    id, tenantId: "tenant-a", referenceNo: `RCV-${id}`, partyName: "Noor", partyType: "company", status: "pending",
    amountTotal: 5000, amountPaid: 0, contactPhone: "03001234567", doNotMessage: false, deletedAt: null,
    dueDate: "2026-09-25", invoiceDate: "2026-09-01",
  };
}

beforeEach(() => {
  memory.reset();
  clearPendingBillingReceipts();
  sends.count = 0;
  sends.providerMessageId = "wamid.test";
  delete process.env.SQA_OPT_OUT;
  delete process.env.SQA_SHIFT_SCHEDULE;
  delete process.env.WHATSAPP_APP_SECRET;
  delete process.env.WHATSAPP_BILLING_DRY_RUN;
  vi.useFakeTimers();
  vi.setSystemTime(KARACHI_CLOCK.defaultNow);
  memory.rows.whatsAppBillingTemplate.push({
    id: "tpl", tenantId: "tenant-a", name: "Friendly reminder", metaTemplateName: "erp_party_document", isDefault: true,
  });
  memory.rows.receivable.push(receivable());
});

describe("WhatsApp Billing SQA package", () => {
  it("WH-005 WH-004 rejects unsigned and badly signed webhook posts", async () => {
    memory.rows.whatsAppBillingMessage.push({
      id: "m1", tenantId: "tenant-a", providerMessageId: "wamid.abc", status: "sent", error: "old",
    });
    const body = JSON.stringify({
      entry: [{ changes: [{ value: { statuses: [{ id: "wamid.abc", status: "read", timestamp: "1761200000" }] } }] }],
    });
    const unsigned = await webhookPost(new Request("http://localhost/api/whatsapp/billing-webhook", { method: "POST", body }));
    expect(unsigned.status).toBe(403);
    expect(memory.rows.whatsAppBillingMessage[0]?.status).toBe("sent");

    process.env.WHATSAPP_APP_SECRET = "test-secret";
    const bad = await webhookPost(new Request("http://localhost/api/whatsapp/billing-webhook", {
      method: "POST",
      headers: { "x-hub-signature-256": "sha256=deadbeef" },
      body,
    }));
    expect(bad.status).toBe(403);
    expect(memory.rows.whatsAppBillingMessage[0]?.status).toBe("sent");
  });

  it("WH-001 echoes the challenge only for the configured verify token", async () => {
    process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN = "verify-me";
    const ok = await webhookGet(new Request("http://localhost/api/whatsapp/billing-webhook?hub.mode=subscribe&hub.verify_token=verify-me&hub.challenge=12345"));
    expect(ok.status).toBe(200);
    expect(await ok.text()).toBe("12345");
    const denied = await webhookGet(new Request("http://localhost/api/whatsapp/billing-webhook?hub.mode=subscribe&hub.verify_token=nope&hub.challenge=12345"));
    expect(denied.status).toBe(403);
  });

  it("WH-015 WH-016 does not update colliding provider ids", async () => {
    memory.rows.whatsAppBillingMessage.push(
      { id: "a", tenantId: "tenant-a", providerMessageId: "wamid.shared", status: "sent", error: "" },
      { id: "b", tenantId: "tenant-b", providerMessageId: "wamid.shared", status: "sent", error: "" },
    );
    await applyBillingStatusUpdate({ providerMessageId: "wamid.shared", status: "delivered", at: "2026-10-23T01:00:00.000Z" });
    expect(memory.rows.whatsAppBillingMessage.every((row) => row.status === "sent")).toBe(true);
  });

  it("WH-020 clears a stale failure when delivery is confirmed", async () => {
    memory.rows.whatsAppBillingMessage.push({
      id: "m1", tenantId: "tenant-a", providerMessageId: "wamid.one", status: "failed", error: "Earlier failure",
    });
    await applyBillingStatusUpdate({ providerMessageId: "wamid.one", status: "delivered", at: "2026-10-23T01:00:00.000Z" });
    expect(memory.rows.whatsAppBillingMessage[0]).toMatchObject({ status: "delivered", error: "" });
  });

  it("WH-014 PDF-028 applies a receipt that arrived before the provider id was saved", async () => {
    sends.providerMessageId = "wamid.race";
    await applyBillingStatusUpdate({ providerMessageId: "wamid.race", status: "delivered", at: "2026-10-23T01:00:00.000Z" });
    const result = await sendBillingReminder(sendInput);
    expect(result.status).toBe("sent");
    expect(memory.rows.whatsAppBillingMessage[0]).toMatchObject({
      providerMessageId: "wamid.race",
      status: "delivered",
    });
  });

  it("HIS-016 counts a delivery on the day the reminder was queued", async () => {
    memory.rows.whatsAppBillingMessage.push({
      id: "old", tenantId: "tenant-a", receivableId: "r1", status: "delivered", balanceAmount: 500,
      createdAt: "2026-10-22T10:00:00.000Z", sentAt: "2026-10-22T10:00:00.000Z",
      deliveredAt: "2026-10-23T01:00:00.000Z", readAt: null, partyName: "Noor", invoiceNo: "RCV-r1",
      templateId: "tpl", error: "", triggeredBy: "Admin", phone: "923001234567",
    });
    const now = new Date("2026-10-23T12:00:00.000Z");
    // Queued on Karachi 22 Oct, delivered on the 23rd: the delivery counts on the 22nd.
    const queuedDay = await billingLogStats("tenant-a", { from: "2026-10-22", to: "2026-10-22" }, now);
    expect(queuedDay.summary.delivered).toBe(1);
    expect(queuedDay.summary.amountReminded).toBe(500);
    const deliveredDay = await billingLogStats("tenant-a", { from: "2026-10-23", to: "2026-10-23" }, now);
    expect(deliveredDay.summary.total).toBe(0);
    expect(deliveredDay.summary.delivered).toBe(0);
  });

  it("CMP-029 reclaims a queued reminder that never reached WhatsApp", async () => {
    memory.rows.whatsAppBillingMessage.push({
      id: "stuck", tenantId: "tenant-a", receivableId: "r1", cycleKey: sendInput.cycleKey, status: "queued",
      providerMessageId: "", templateId: "tpl", createdAt: new Date(Date.now() - 16 * 60 * 1000).toISOString(),
    });
    const result = await sendBillingReminder(sendInput);
    expect(result.status).toBe("sent");
    expect(sends.count).toBe(1);
    expect(memory.rows.whatsAppBillingMessage).toHaveLength(1);
    expect(memory.rows.whatsAppBillingMessage[0]?.status).toBe("sent");
  });

  it("SEC-004 skips the provider when the party opts out before submit", async () => {
    process.env.SQA_OPT_OUT = "1";
    const result = await sendBillingReminder(sendInput);
    expect(result).toMatchObject({ status: "skipped", error: "This party opted out." });
    expect(sends.count).toBe(0);
    expect(memory.rows.whatsAppBillingMessage[0]?.status).toBe("failed");
  });

  it("SEC-024 keeps a successful send when the audit write fails", async () => {
    vi.spyOn(db.auditEvent, "create").mockRejectedValueOnce(new Error("audit down"));
    const result = await sendBillingReminder(sendInput);
    expect(result.status).toBe("sent");
    expect(memory.rows.whatsAppBillingMessage[0]?.status).toBe("sent");
  });

  it("CMP-030 does not retry a timeout that may already have been accepted", async () => {
    let calls = 0;
    const result = await sendWithBackoff(async () => {
      calls += 1;
      return providerTransportFailure(Object.assign(new Error("timeout"), { name: "TimeoutError" }));
    });
    expect(calls).toBe(1);
    expect(result).toMatchObject({ ok: false, retryable: false });
  });

  it("PDF-023 refuses dry-run success in production", () => {
    process.env.WHATSAPP_BILLING_DRY_RUN = "true";
    vi.stubEnv("NODE_ENV", "production");
    expect(billingDryRunActive()).toBe(false);
    vi.stubEnv("NODE_ENV", "test");
    delete process.env.WHATSAPP_BILLING_DRY_RUN;
    expect(billingDryRunActive()).toBe(false);
  });

  it("CSV-008 CSV-009 neutralizes formula cells hidden behind whitespace", () => {
    expect(billingCsvCell("=HYPERLINK(\"http://evil\")")).toBe(`"'=HYPERLINK(""http://evil"")"`);
    expect(billingCsvCell("\t=1+1")).toBe(`"'\t=1+1"`);
    expect(billingCsvCell("\u200B@SUM(1)")).toBe(`"'\u200B@SUM(1)"`);
    expect(billingCsvCell("Noor")).toBe(`"Noor"`);
  });

  // Builds and scans 20,000 in-memory rows: about 18s alone, so allow room when the whole suite runs in parallel.
  it("SET-015 URL-007 surfaces the open-invoice and search ceilings", { timeout: 120_000 }, async () => {
    memory.rows.receivable.length = 0;
    for (let i = 0; i < 20_000; i += 1) memory.rows.receivable.push(receivable(`n${i}`));
    const workspace = await listBillingWorkspace("tenant-a", {});
    expect(workspace.truncated).toBe(true);
    expect(workspace.total).toBe(20_000);

    memory.rows.receivable.length = 0;
    memory.rows.receivable.push(receivable("kept"), receivable("dropped"));
    for (let i = 0; i < 501; i += 1) {
      memory.rows.collectionInvoice.push({
        id: `inv-${i}`, tenantId: "tenant-a", receivableId: i === 500 ? "dropped" : "kept",
        invoiceNo: `CAP-${i}`, status: "final", mergedIntoId: null,
      });
    }
    const searched = await listBillingWorkspace("tenant-a", { q: "CAP" });
    expect(searched.searchCapped).toBe(true);
    expect(searched.rows.map((row) => row.id)).not.toContain("dropped");
  });

  it("RUN-026 does not overwrite a schedule saved while a run is in progress", async () => {
    process.env.SQA_SHIFT_SCHEDULE = "1";
    memory.rows.whatsAppBillingAutomation.push({
      id: "rule", tenantId: "tenant-a", name: "Weekly", frequency: "weekly", weekday: 1, dayOfMonth: 1,
      timeOfDay: "09:00", timezone: "Asia/Karachi", audience: "selected", receivableIds: '["r1"]',
      filtersJson: "{}", templateId: "tpl", isActive: true, lastRunAt: null, nextRunAt: "2026-10-19T04:00:00.000Z",
    });
    await runBillingAutomationNow("tenant-a", "rule", "Admin", "user");
    expect(memory.rows.whatsAppBillingAutomation[0]?.nextRunAt).toBe("2099-01-01T00:00:00.000Z");
    expect(memory.rows.whatsAppBillingAutomation[0]?.lastRunAt).toBeTruthy();
  });

  it("RUN-020 RUN-023 RUN-022 billing has no anonymous cron route", () => {
    expect(existsSync("src/app/api/cron/whatsapp-billing/route.ts")).toBe(false);
  });
});
