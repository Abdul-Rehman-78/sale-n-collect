import { beforeEach, describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";
import { billingDbMockExports, getBillingTestHarness } from "@/lib/collections/whatsapp-billing/testing/hoisted-memory";
import { ACTORS, TENANT_A, TENANT_B } from "@/lib/collections/whatsapp-billing/testing/actors";
import { KARACHI_CLOCK } from "@/lib/collections/whatsapp-billing/testing/clock";
import { billingTemplate, receivable } from "@/lib/collections/whatsapp-billing/testing/fixtures";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { PermissionDeniedError, requirePermission } from "@/lib/permissions/require";

const memory = getBillingTestHarness().memory;
const ctx = { actor: ACTORS["U-FULL"] };

vi.mock("@/lib/db", () => billingDbMockExports());
vi.mock("@/lib/company-context", () => ({ resolveCompanyForTenant: async () => ({ name: "Amekit Sales and Collect" }) }));
vi.mock("@/lib/tenant-scope", () => ({
  requireTenantId: async () => ctx.actor.tenantId,
  runUnscoped: (fn: () => unknown) => fn(),
}));
vi.mock("@/lib/permissions/session-guard", () => ({
  requireSessionPermissions: async () => ({
    user: {
      id: ctx.actor.userId,
      role: "admin",
      tenantId: ctx.actor.tenantId,
      email: "t@test.com",
      name: ctx.actor.name,
    },
    permissions: { keys: ctx.actor.keys, isSuperadminBypass: ctx.actor.bypass },
  }),
  guardPermission: (key: PermissionKey, permissions: Parameters<typeof requirePermission>[1]) =>
    requirePermission(key, permissions),
  isPermissionDenied: (err: unknown) => err instanceof PermissionDeniedError,
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/collections/whatsapp-billing/document-pdf", () => ({
  loadBillingDocumentPdf: async () => ({
    ok: true,
    filename: "x.pdf",
    documentLabel: "Payment request",
    content: Buffer.from("p"),
  }),
}));
vi.mock("@/lib/whatsapp/company-connection", () => ({
  resolveCompanyWhatsAppSendingAccount: async () => ({ status: "unavailable" }),
}));
vi.mock("@/lib/collections/whatsapp-billing/party-send", () => ({
  sendBillingPartyDocument: vi.fn(async () => ({ ok: true, providerMessageId: "wamid.sec-test" })),
}));

import { db } from "@/lib/db";
import { billingCsvDocument } from "@/lib/collections/whatsapp-billing/csv";
import { applyBillingStatusUpdate, listBillingLog } from "@/lib/collections/whatsapp-billing/service";
import { GET as webhookGet, POST as webhookPost } from "@/app/api/whatsapp/billing-webhook/route";
import { showWhen } from "@/components/collections/whatsapp-billing/billing-ui";
import { WHATSAPP_STATUS_LABEL } from "@/lib/collections/whatsapp-billing/types";
import { isPermissionDenied } from "@/lib/permissions/session-guard";
import {
  deleteWhatsAppBillingAutomation,
  deleteWhatsAppBillingTemplate,
  loadWhatsAppBilling,
  loadWhatsAppBillingApprovedTemplate,
  loadWhatsAppBillingAudienceNames,
  loadWhatsAppBillingAutomations,
  loadWhatsAppBillingLogs,
  loadWhatsAppBillingSelection,
  loadWhatsAppBillingSelectionWindow,
  loadWhatsAppBillingTemplates,
  previewWhatsAppBilling,
  retryWhatsAppBillingMessage,
  runWhatsAppBillingAutomation,
  saveWhatsAppBillingAutomation,
  saveWhatsAppBillingTemplate,
  sendWhatsAppBillingOne,
  sendWhatsAppBillingTest,
  setWhatsAppBillingAutomationActive,
  updateWhatsAppBillingPhone,
} from "@/actions/whatsapp-billing";

function useActor(id: keyof typeof ACTORS) {
  ctx.actor = ACTORS[id];
}

function billingMessage(overrides: Record<string, unknown> = {}) {
  return {
    id: "msg-1",
    tenantId: TENANT_A,
    receivableId: "a1",
    status: "sent",
    providerMessageId: "wamid.abc",
    templateId: "tpl-friendly",
    cycleKey: "manual:2026-10-23",
    phone: "923001234567",
    partyName: "Noor",
    invoiceNo: "I-1",
    balanceAmount: 1,
    createdAt: "2026-10-23T00:00:00.000Z",
    sentAt: "2026-10-23T00:00:00.000Z",
    deliveredAt: null,
    readAt: null,
    error: "",
    triggeredBy: "Admin",
    ...overrides,
  };
}

async function signedWebhookPost(body: string, secret = "test-secret") {
  const sig = `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;
  return webhookPost(
    new Request("http://localhost/api/whatsapp/billing-webhook", {
      method: "POST",
      headers: { "x-hub-signature-256": sig, "Content-Type": "application/json" },
      body,
    }),
  );
}

function historyExportRows(
  rows: Awaited<ReturnType<typeof listBillingLog>>["rows"],
) {
  return [
    ["Date", "Party", "Invoice", "Notice", "Status", "Error", "Triggered by"],
    ...rows.map((row) => [
      showWhen(row.sentAt ?? row.createdAt),
      row.partyName,
      row.invoiceNo,
      row.templateName,
      WHATSAPP_STATUS_LABEL[row.status],
      row.error,
      row.triggeredBy,
    ]),
  ];
}

beforeEach(() => {
  vi.restoreAllMocks();
  memory.reset();
  useActor("U-FULL");
  delete process.env.WHATSAPP_APP_SECRET;
  delete process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN;
  vi.useFakeTimers();
  vi.setSystemTime(KARACHI_CLOCK.defaultNow);
  memory.rows.whatsAppBillingTemplate.push(billingTemplate(), billingTemplate({ id: "tpl-b", tenantId: TENANT_B }));
  memory.rows.receivable.push(receivable("a1"), receivable("b1", { tenantId: TENANT_B }));
});

describe("WH webhook HMAC and status ordering", () => {
  it("WH-002 returns 403 for wrong verify token or hub.mode", async () => {
    process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN = "verify-me";
    const missingMode = await webhookGet(
      new Request("http://localhost/api/whatsapp/billing-webhook?hub.verify_token=verify-me&hub.challenge=99"),
    );
    expect(missingMode.status).toBe(403);
    const wrongToken = await webhookGet(
      new Request(
        "http://localhost/api/whatsapp/billing-webhook?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=99",
      ),
    );
    expect(wrongToken.status).toBe(403);
    expect(await wrongToken.text()).not.toBe("99");
  });

  it("WH-003 accepts a signed POST and updates the matching message", async () => {
    process.env.WHATSAPP_APP_SECRET = "test-secret";
    memory.rows.whatsAppBillingMessage.push(billingMessage());
    const body = JSON.stringify({
      entry: [{ changes: [{ value: { statuses: [{ id: "wamid.abc", status: "delivered", timestamp: "1761200000" }] } }] }],
    });
    const res = await signedWebhookPost(body);
    expect(res.status).toBe(200);
    expect(memory.rows.whatsAppBillingMessage[0]?.status).toBe("delivered");
  });

  it("WH-006 returns ok for invalid JSON when HMAC is valid", async () => {
    process.env.WHATSAPP_APP_SECRET = "test-secret";
    memory.rows.whatsAppBillingMessage.push(billingMessage());
    const body = "{not-json";
    const res = await signedWebhookPost(body);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(memory.rows.whatsAppBillingMessage[0]?.status).toBe("sent");
  });

  it("WH-007 noop success for payload without statuses", async () => {
    process.env.WHATSAPP_APP_SECRET = "test-secret";
    memory.rows.whatsAppBillingMessage.push(billingMessage());
    const body = JSON.stringify({ entry: [{ changes: [{ value: { messages: [] } }] }] });
    const res = await signedWebhookPost(body);
    expect(res.status).toBe(200);
    expect(memory.rows.whatsAppBillingMessage[0]?.status).toBe("sent");
  });

  it("WH-008 ignores unknown status, missing id, and unrelated provider ids", async () => {
    process.env.WHATSAPP_APP_SECRET = "test-secret";
    memory.rows.whatsAppBillingMessage.push(billingMessage());
    const body = JSON.stringify({
      entry: [{
        changes: [{
          value: {
            statuses: [
              { id: "wamid.abc", status: "weird" },
              { status: "delivered" },
              { id: "wamid.missing", status: "read", timestamp: "1761200000" },
            ],
          },
        }],
      }],
    });
    await signedWebhookPost(body);
    expect(memory.rows.whatsAppBillingMessage[0]?.status).toBe("sent");
  });

  it("WH-009 advances sent, delivered, and read with timestamps", async () => {
    memory.rows.whatsAppBillingMessage.push(billingMessage({ status: "queued", sentAt: null }));
    await applyBillingStatusUpdate({ providerMessageId: "wamid.abc", status: "sent", at: "2026-10-23T01:00:00.000Z" });
    await applyBillingStatusUpdate({ providerMessageId: "wamid.abc", status: "delivered", at: "2026-10-23T02:00:00.000Z" });
    await applyBillingStatusUpdate({ providerMessageId: "wamid.abc", status: "read", at: "2026-10-23T03:00:00.000Z" });
    expect(memory.rows.whatsAppBillingMessage[0]).toMatchObject({
      status: "read",
      sentAt: "2026-10-23T01:00:00.000Z",
      deliveredAt: "2026-10-23T02:00:00.000Z",
      readAt: "2026-10-23T03:00:00.000Z",
    });
  });

  it("WH-010 does not downgrade delivered to sent", async () => {
    memory.rows.whatsAppBillingMessage.push(billingMessage({ status: "delivered", deliveredAt: "2026-10-23T02:00:00.000Z" }));
    await applyBillingStatusUpdate({ providerMessageId: "wamid.abc", status: "sent", at: "2026-10-23T03:00:00.000Z" });
    expect(memory.rows.whatsAppBillingMessage[0]?.status).toBe("delivered");
  });

  it("WH-011 retains read when a later delivered event arrives", async () => {
    memory.rows.whatsAppBillingMessage.push(
      billingMessage({ status: "read", readAt: "2026-10-23T03:00:00.000Z", deliveredAt: "2026-10-23T02:00:00.000Z" }),
    );
    await applyBillingStatusUpdate({ providerMessageId: "wamid.abc", status: "delivered", at: "2026-10-23T04:00:00.000Z" });
    expect(memory.rows.whatsAppBillingMessage[0]?.status).toBe("read");
    expect(memory.rows.whatsAppBillingMessage[0]?.readAt).toBe("2026-10-23T03:00:00.000Z");
  });

  it("WH-012 stores provider failure text on failed status", async () => {
    memory.rows.whatsAppBillingMessage.push(billingMessage({ status: "queued" }));
    await applyBillingStatusUpdate({
      providerMessageId: "wamid.abc",
      status: "failed",
      error: "Meta rejected",
      at: "2026-10-23T01:00:00.000Z",
    });
    expect(memory.rows.whatsAppBillingMessage[0]).toMatchObject({ status: "failed", error: "Meta rejected" });
    await applyBillingStatusUpdate({ providerMessageId: "wamid.abc", status: "sent", at: "2026-10-23T02:00:00.000Z" });
    expect(memory.rows.whatsAppBillingMessage[0]?.status).toBe("sent");
    expect(memory.rows.whatsAppBillingMessage[0]?.error).toBe("");
  });

  it("WH-013 recovers to delivered after an earlier failed receipt", async () => {
    memory.rows.whatsAppBillingMessage.push(billingMessage({ status: "failed", error: "Transient" }));
    await applyBillingStatusUpdate({ providerMessageId: "wamid.abc", status: "delivered", at: "2026-10-23T02:00:00.000Z" });
    expect(memory.rows.whatsAppBillingMessage[0]).toMatchObject({ status: "delivered", error: "" });
  });

  it("WH-017 processes one hundred signed statuses in a single POST", async () => {
    process.env.WHATSAPP_APP_SECRET = "test-secret";
    for (let i = 0; i < 100; i += 1) {
      memory.rows.whatsAppBillingMessage.push(
        billingMessage({ id: `m-${i}`, providerMessageId: `wamid.${i}`, status: "sent" }),
      );
    }
    const statuses = Array.from({ length: 100 }, (_, i) => ({
      id: `wamid.${i}`,
      status: "delivered",
      timestamp: String(1_761_200_000 + i),
    }));
    const body = JSON.stringify({ entry: [{ changes: [{ value: { statuses } }] }] });
    const res = await signedWebhookPost(body);
    expect(res.status).toBe(200);
    expect(memory.rows.whatsAppBillingMessage.every((row) => row.status === "delivered")).toBe(true);
  });

  it("WH-018 replays an identical signed webhook without duplicate transitions", async () => {
    process.env.WHATSAPP_APP_SECRET = "test-secret";
    memory.rows.whatsAppBillingMessage.push(billingMessage());
    const body = JSON.stringify({
      entry: [{ changes: [{ value: { statuses: [{ id: "wamid.abc", status: "read", timestamp: "1761200000" }] } }] }],
    });
    for (let i = 0; i < 3; i += 1) {
      const res = await signedWebhookPost(body);
      expect(res.status).toBe(200);
    }
    expect(memory.rows.whatsAppBillingMessage).toHaveLength(1);
    expect(memory.rows.whatsAppBillingMessage[0]?.readAt).toBe(new Date(1_761_200_000 * 1000).toISOString());
  });

  it("WH-019 ignores failed webhook after message is already read", async () => {
    process.env.WHATSAPP_APP_SECRET = "test-secret";
    memory.rows.whatsAppBillingMessage.push(
      billingMessage({ status: "read", readAt: "2026-10-23T03:00:00.000Z", error: "" }),
    );
    const body = JSON.stringify({
      entry: [{
        changes: [{
          value: {
            statuses: [{ id: "wamid.abc", status: "failed", timestamp: "1761200100", errors: [{ title: "Late fail" }] }],
          },
        }],
      }],
    });
    await signedWebhookPost(body);
    expect(memory.rows.whatsAppBillingMessage[0]).toMatchObject({ status: "read", error: "" });
  });

  it("WH-021 returns 500 when the database update throws", async () => {
    process.env.WHATSAPP_APP_SECRET = "test-secret";
    memory.rows.whatsAppBillingMessage.push(billingMessage());
    vi.spyOn(db.whatsAppBillingMessage, "updateManyReturning").mockRejectedValueOnce(new Error("db down"));
    const body = JSON.stringify({
      entry: [{ changes: [{ value: { statuses: [{ id: "wamid.abc", status: "delivered", timestamp: "1761200000" }] } }] }],
    });
    const res = await signedWebhookPost(body);
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ ok: false });
  });

  it("WH-022 rejects signature computed on re-serialized JSON instead of raw bytes", async () => {
    process.env.WHATSAPP_APP_SECRET = "test-secret";
    const canonical = '{"entry":[{"changes":[{"value":{"statuses":[{"id":"wamid.abc","status":"delivered","timestamp":"1761200000"}]}}]}]}';
    const raw = canonical.replace('"entry":[', '"entry": [');
    expect(raw).not.toBe(canonical);
    const wrongSig = `sha256=${createHmac("sha256", "test-secret").update(canonical).digest("hex")}`;
    memory.rows.whatsAppBillingMessage.push(billingMessage());
    const res = await webhookPost(
      new Request("http://localhost/api/whatsapp/billing-webhook", {
        method: "POST",
        headers: { "x-hub-signature-256": wrongSig },
        body: raw,
      }),
    );
    expect(res.status).toBe(403);
    expect(memory.rows.whatsAppBillingMessage[0]?.status).toBe("sent");
  });

  it("WH-023 rejects oversize signed payloads with 413", async () => {
    process.env.WHATSAPP_APP_SECRET = "test-secret";
    const pad = "x".repeat(1_000_001);
    const body = JSON.stringify({ entry: [], pad });
    const res = await signedWebhookPost(body);
    expect(res.status).toBe(413);
  });

  it("WH-024 falls back to now when status timestamp is missing or invalid", async () => {
    process.env.WHATSAPP_APP_SECRET = "test-secret";
    memory.rows.whatsAppBillingMessage.push(billingMessage({ status: "queued", sentAt: null }));
    const body = JSON.stringify({
      entry: [{ changes: [{ value: { statuses: [{ id: "wamid.abc", status: "sent" }] } }] }],
    });
    await signedWebhookPost(body);
    expect(memory.rows.whatsAppBillingMessage[0]?.sentAt).toBe(KARACHI_CLOCK.defaultNow.toISOString());
    const badTs = JSON.stringify({
      entry: [{ changes: [{ value: { statuses: [{ id: "wamid.abc", status: "delivered", timestamp: "not-a-number" }] } }] }],
    });
    await signedWebhookPost(badTs);
    expect(memory.rows.whatsAppBillingMessage[0]?.deliveredAt).toBe(KARACHI_CLOCK.defaultNow.toISOString());
  });
});

describe("CSV export correctness and safety", () => {
  function seedLogRow(i: number, tenantId = TENANT_A, overrides: Record<string, unknown> = {}) {
    memory.rows.whatsAppBillingMessage.push({
      ...billingMessage({
        id: `log-${i}`,
        tenantId,
        receivableId: `r-${i}`,
        invoiceNo: `INV-${i}`,
        partyName: `Party ${i}`,
      }),
      ...overrides,
    });
  }

  it("CSV-001 allows view-only export of three tenant rows", async () => {
    useActor("U-VIEW");
    seedLogRow(1);
    seedLogRow(2);
    seedLogRow(3);
    const result = await loadWhatsAppBillingLogs({ exportAll: true });
    expect(result.rows).toHaveLength(3);
    const csv = billingCsvDocument(historyExportRows(result.rows));
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv.split("\r\n").length).toBe(4);
  });

  it("CSV-002 scopes export to the signed-in tenant", async () => {
    useActor("U-VIEW");
    seedLogRow(1);
    seedLogRow(2, TENANT_B, { partyName: "Tenant B leak", phone: "923009999999" });
    const result = await loadWhatsAppBillingLogs({ exportAll: true });
    expect(result.rows.every((row) => !row.partyName.includes("Tenant B"))).toBe(true);
    expect(result.rows).toHaveLength(1);
  });

  it("CSV-003 applies the same filters as the history list for export", async () => {
    useActor("U-VIEW");
    seedLogRow(1, TENANT_A, { status: "failed", partyName: "Alpha", createdAt: "2026-10-20T00:00:00.000Z" });
    seedLogRow(2, TENANT_A, { status: "sent", partyName: "Beta", createdAt: "2026-10-21T00:00:00.000Z" });
    const paged = await loadWhatsAppBillingLogs({ status: "failed", q: "Alpha", page: 2, pageSize: 25 });
    const exported = await loadWhatsAppBillingLogs({ status: "failed", q: "Alpha", exportAll: true, page: 99 });
    expect(paged.rows).toHaveLength(0);
    expect(exported.rows).toHaveLength(1);
    expect(exported.rows[0]?.partyName).toBe("Alpha");
  });

  it("CSV-004 caps export at 5000 rows when more exist", async () => {
    useActor("U-VIEW");
    for (let i = 0; i < 5001; i += 1) seedLogRow(i);
    const result = await loadWhatsAppBillingLogs({ exportAll: true });
    expect(result.total).toBe(5001);
    expect(result.rows).toHaveLength(5000);
  });

  it("CSV-005 exports exactly 5000 rows without implying a cap", async () => {
    useActor("U-VIEW");
    for (let i = 0; i < 5000; i += 1) seedLogRow(i);
    const result = await loadWhatsAppBillingLogs({ exportAll: true });
    expect(result.total).toBe(5000);
    expect(result.rows).toHaveLength(5000);
  });

  it("CSV-007 quotes commas, quotes, newlines, and Unicode safely", async () => {
    const party = `Noor, "Ltd"\r\nユニコード`;
    const csv = billingCsvDocument([["Party"], [party]]);
    expect(csv).toContain(`"${party.replaceAll('"', '""')}"`);
    expect(csv.endsWith("\r\n")).toBe(false);
    expect(csv.includes("\r\n")).toBe(true);
  });

  it("CSV-010 uses sentAt or createdAt for the Date column in export shape", async () => {
    useActor("U-VIEW");
    seedLogRow(1, TENANT_A, { sentAt: null, createdAt: "2026-10-22T18:30:00.000Z", status: "queued" });
    seedLogRow(2, TENANT_A, { sentAt: "2026-10-23T01:00:00.000Z", createdAt: "2026-10-22T00:00:00.000Z" });
    const result = await loadWhatsAppBillingLogs({ exportAll: true });
    const lines = historyExportRows(result.rows);
    expect(lines[1]?.[0]).toBe(showWhen("2026-10-22T18:30:00.000Z"));
    expect(lines[2]?.[0]).toBe(showWhen("2026-10-23T01:00:00.000Z"));
    expect(lines[2]?.[4]).toBe(WHATSAPP_STATUS_LABEL.sent);
  });

  it("CSV-011 ignores forged pageSize and still caps export at 5000", async () => {
    useActor("U-VIEW");
    for (let i = 0; i < 6000; i += 1) seedLogRow(i);
    const result = await loadWhatsAppBillingLogs({ exportAll: true, pageSize: 1_000_000, page: 50 });
    expect(result.rows).toHaveLength(5000);
  });
});

describe("SEC security and isolation", () => {
  beforeEach(() => {
    memory.rows.whatsAppBillingMessage.push({
      id: "msg-fail",
      tenantId: TENANT_A,
      receivableId: "a1",
      status: "failed",
      templateId: "tpl-friendly",
      cycleKey: "manual:2026-10-22",
      phone: "923001234567",
    });
    memory.rows.whatsAppBillingMessage.push({
      id: "msg-b",
      tenantId: TENANT_B,
      receivableId: "b1",
      status: "failed",
      templateId: "tpl-b",
      cycleKey: "manual:2026-10-22",
      phone: "923001111111",
    });
    memory.rows.whatsAppBillingAutomation.push({
      id: "rule-b",
      tenantId: TENANT_B,
      name: "B rule",
      frequency: "weekly",
      weekday: 1,
      dayOfMonth: 1,
      timeOfDay: "09:00",
      timezone: "Asia/Karachi",
      audience: "selected",
      receivableIds: '["b1"]',
      filtersJson: "{}",
      templateId: "tpl-b",
      isActive: true,
      nextRunAt: null,
      lastRunAt: null,
    });
  });

  it("SEC-001 blocks cross-tenant and privilege violations on every billing action", async () => {
    useActor("U-VIEW");
    const workspace = await loadWhatsAppBilling({});
    expect(workspace.rows.map((row) => row.id)).toEqual(["a1"]);

    await expect(loadWhatsAppBillingSelection(["b1"])).resolves.toEqual([]);
    await expect(loadWhatsAppBillingSelectionWindow({}, { kind: "all" })).resolves.toBeTruthy();
    await expect(loadWhatsAppBillingAudienceNames()).resolves.not.toContain("Tenant B");

    await expect(setWhatsAppBillingAutomationActive("rule-b", false)).rejects.toSatisfy(isPermissionDenied);
    await expect(
      sendWhatsAppBillingOne({ receivableId: "b1", templateId: "tpl-friendly", cycleKey: "manual:2026-10-23" }),
    ).rejects.toSatisfy(isPermissionDenied);
    await expect(previewWhatsAppBilling("b1", "tpl-friendly")).rejects.toSatisfy(isPermissionDenied);
    await expect(updateWhatsAppBillingPhone("b1", "03007776655", false)).rejects.toSatisfy(isPermissionDenied);
    await expect(sendWhatsAppBillingTest("tpl-friendly", "03001234567")).rejects.toSatisfy(isPermissionDenied);

    const templates = await loadWhatsAppBillingTemplates();
    expect(templates.every((tpl) => tpl.id !== "tpl-b")).toBe(true);
    await loadWhatsAppBillingApprovedTemplate();
    await expect(
      saveWhatsAppBillingTemplate({
        name: "X",
        metaTemplateName: "erp_party_document",
        language: "en",
        body: "",
        variableKeys: [],
        paymentInstructions: "",
        isDefault: false,
      }),
    ).rejects.toSatisfy(isPermissionDenied);
    await expect(deleteWhatsAppBillingTemplate("tpl-b")).rejects.toSatisfy(isPermissionDenied);

    await loadWhatsAppBillingAutomations();
    await expect(
      saveWhatsAppBillingAutomation({
        name: "X",
        frequency: "weekly",
        weekday: 1,
        dayOfMonth: 1,
        timeOfDay: "09:00",
        timezone: "Asia/Karachi",
        audience: "selected",
        receivableIds: ["b1"],
        filters: {},
        templateId: "tpl-friendly",
        isActive: true,
      }),
    ).rejects.toSatisfy(isPermissionDenied);
    await expect(deleteWhatsAppBillingAutomation("rule-b")).rejects.toSatisfy(isPermissionDenied);
    await expect(runWhatsAppBillingAutomation("rule-b")).rejects.toSatisfy(isPermissionDenied);

    const logs = await loadWhatsAppBillingLogs({ exportAll: true });
    expect(logs.rows.every((row) => row.id !== "msg-b")).toBe(true);

    await expect(retryWhatsAppBillingMessage("msg-b")).rejects.toSatisfy(isPermissionDenied);
  });

  it("SEC-003 keeps bearer tokens out of stored billing errors", async () => {
    memory.rows.whatsAppBillingMessage.length = 0;
    memory.rows.whatsAppBillingMessage.push(billingMessage({ status: "queued" }));
    await applyBillingStatusUpdate({
      providerMessageId: "wamid.abc",
      status: "failed",
      error: "Provider said bearer abc.secret.token for 923001234567",
      at: "2026-10-23T01:00:00.000Z",
    });
    expect(memory.rows.whatsAppBillingMessage[0]?.error).not.toMatch(/abc\.secret\.token/);
    expect(memory.rows.whatsAppBillingMessage[0]?.error).toContain("bearer [redacted]");
  });

  it("SEC-005 keeps webhook status updates from crossing tenants with shared provider ids", async () => {
    memory.rows.whatsAppBillingMessage.push(
      billingMessage({ id: "a-shared", tenantId: TENANT_A, providerMessageId: "wamid.shared" }),
      billingMessage({ id: "b-shared", tenantId: TENANT_B, providerMessageId: "wamid.shared" }),
    );
    await applyBillingStatusUpdate({ providerMessageId: "wamid.shared", status: "delivered", at: "2026-10-23T01:00:00.000Z" });
    expect(memory.rows.whatsAppBillingMessage.filter((row) => row.providerMessageId === "wamid.shared").every((row) => row.status === "sent")).toBe(
      true,
    );
  });

  it("SEC-006 tolerates fuzzed filter strings without prototype pollution", async () => {
    useActor("U-VIEW");
    const payload = Object.assign(
      { q: "'; DROP TABLE--", status: "sent", from: "2026-01-01", to: "2099-12-31" },
      JSON.parse('{"__proto__":{"polluted":true}}'),
    );
    const result = await loadWhatsAppBilling(payload as Parameters<typeof loadWhatsAppBilling>[0]);
    expect(Object.prototype.hasOwnProperty.call(result, "polluted")).toBe(false);
    expect(result.rows).toEqual([]);
  });

  it("SEC-007 redacts token-like fragments from user-visible history errors", async () => {
    useActor("U-VIEW");
    memory.rows.whatsAppBillingMessage.push(billingMessage({ status: "queued" }));
    await applyBillingStatusUpdate({
      providerMessageId: "wamid.abc",
      status: "failed",
      error: "access_token=super-secret",
      at: "2026-10-23T01:00:00.000Z",
    });
    const log = await loadWhatsAppBillingLogs({ exportAll: true });
    expect(log.rows[0]?.error).toContain("[redacted]");
    expect(log.rows[0]?.error).not.toContain("super-secret");
  });

  it("SEC-025 keeps monotonic status under rapid webhook and service updates on one row", async () => {
    memory.rows.whatsAppBillingMessage.push(billingMessage({ status: "sent" }));
    await applyBillingStatusUpdate({ providerMessageId: "wamid.abc", status: "delivered", at: "2026-10-23T02:00:00.000Z" });
    await applyBillingStatusUpdate({ providerMessageId: "wamid.abc", status: "read", at: "2026-10-23T03:00:00.000Z" });
    await applyBillingStatusUpdate({ providerMessageId: "wamid.abc", status: "sent", at: "2026-10-23T01:30:00.000Z" });
    await applyBillingStatusUpdate({ providerMessageId: "wamid.abc", status: "failed", at: "2026-10-23T04:00:00.000Z", error: "Late fail" });
    const row = memory.rows.whatsAppBillingMessage.find((entry) => entry.providerMessageId === "wamid.abc");
    expect(row?.status).toBe("read");
    expect(row?.deliveredAt).toBeTruthy();
    expect(row?.readAt).toBe("2026-10-23T03:00:00.000Z");

    for (let i = 0; i < 30; i += 1) {
      memory.rows.whatsAppBillingMessage.length = 0;
      memory.rows.whatsAppBillingMessage.push(billingMessage({ id: `race-${i}`, status: "sent", providerMessageId: "wamid.race" }));
      await Promise.all([
        applyBillingStatusUpdate({ providerMessageId: "wamid.race", status: "delivered", at: "2026-10-23T02:00:00.000Z" }),
        applyBillingStatusUpdate({ providerMessageId: "wamid.race", status: "read", at: "2026-10-23T03:00:00.000Z" }),
      ]);
      expect(memory.rows.whatsAppBillingMessage[0]?.status).toBe("read");
    }
  });

  it("WH-016 refuses a receipt when more than one row shares the provider id", async () => {
    memory.rows.whatsAppBillingMessage.length = 0;
    for (let i = 0; i < 6; i += 1) {
      memory.rows.whatsAppBillingMessage.push(
        billingMessage({ id: `collide-${i}`, providerMessageId: "wamid.many", status: "sent" }),
      );
    }
    await applyBillingStatusUpdate({ providerMessageId: "wamid.many", status: "read", at: "2026-10-23T03:00:00.000Z" });
    expect(memory.rows.whatsAppBillingMessage.every((row) => row.status === "sent")).toBe(true);
  });
});
