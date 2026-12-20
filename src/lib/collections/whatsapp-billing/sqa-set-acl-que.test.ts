import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { PermissionDeniedError, requirePermission } from "@/lib/permissions/require";
import { billingDbMockExports, getBillingTestHarness } from "@/lib/collections/whatsapp-billing/testing/hoisted-memory";
import { ACTORS, TENANT_A, TENANT_B } from "@/lib/collections/whatsapp-billing/testing/actors";
import { billingTemplate, receivable } from "@/lib/collections/whatsapp-billing/testing/fixtures";
import { KARACHI_CLOCK } from "@/lib/collections/whatsapp-billing/testing/clock";
import { LEGACY_BILLING_META_TEMPLATES, BILLING_FIRST_NOTICE_TEMPLATE_NAME, BILLING_PARTY_TEMPLATE_NAME, DEFAULT_BILLING_TEMPLATES } from "@/lib/collections/whatsapp-billing/render";

const memory = getBillingTestHarness().memory;
const partySend = vi.hoisted(() =>
  vi.fn(async (_args?: { toE164?: string }) => ({ ok: true, providerMessageId: "wamid.harness" })),
);
const ctx: {
  actor: {
    id: string;
    tenantId: string;
    userId: string;
    name: string;
    keys: Set<PermissionKey>;
    bypass: boolean;
  };
  sessionDenied: boolean;
} = { actor: ACTORS["U-FULL"], sessionDenied: false };

vi.mock("@/lib/db", () => {
  const base = billingDbMockExports();
  const harness = getBillingTestHarness();
  const withDeleteMany = (table: string) => ({
    ...base.db[table as keyof typeof base.db],
    async deleteMany({ where }: { where: Record<string, unknown> }) {
      const rows = harness.memory.rows[table] ?? [];
      const kept = rows.filter((row) => !Object.entries(where).every(([key, value]) => row[key] === value));
      const removed = rows.length - kept.length;
      harness.memory.rows[table] = kept;
      return { count: removed };
    },
  });
  return {
    db: {
      receivable: base.db.receivable,
      receivableStatusHistory: base.db.receivableStatusHistory,
      whatsAppBillingTemplate: base.db.whatsAppBillingTemplate,
      whatsAppBillingMessage: base.db.whatsAppBillingMessage,
      whatsAppBillingAutomation: withDeleteMany("whatsAppBillingAutomation"),
      collectionInvoice: base.db.collectionInvoice,
      auditEvent: base.db.auditEvent,
    },
  };
});
vi.mock("@/lib/company-context", () => ({ resolveCompanyForTenant: async () => ({ name: "Amekit Sales and Collect" }) }));
vi.mock("@/lib/tenant-scope", () => ({
  requireTenantId: async () => ctx.actor.tenantId,
  runUnscoped: async <T>(fn: () => Promise<T>) => fn(),
}));
vi.mock("@/lib/permissions/session-guard", () => ({
  requireSessionPermissions: async () => {
    if (ctx.sessionDenied) throw new PermissionDeniedError("collections.whatsapp.view" as PermissionKey);
    return {
      user: {
        id: ctx.actor.userId,
        role: ctx.actor.bypass ? "superadmin" : "admin",
        tenantId: ctx.actor.tenantId,
        email: "t@test.com",
        name: ctx.actor.name,
      },
      permissions: { keys: ctx.actor.keys, isSuperadminBypass: ctx.actor.bypass },
    };
  },
  guardPermission: (key: PermissionKey, permissions: Parameters<typeof requirePermission>[1]) =>
    requirePermission(key, permissions),
  isPermissionDenied: (err: unknown) => err instanceof PermissionDeniedError,
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/collections/whatsapp-billing/document-pdf", () => ({
  loadBillingDocumentPdf: async () => ({
    ok: true,
    filename: "RCV_test.pdf",
    documentLabel: "Payment request",
    content: Buffer.from("%PDF"),
  }),
}));
vi.mock("@/lib/whatsapp/company-connection", () => ({
  resolveCompanyWhatsAppSendingAccount: async () => ({ status: "unavailable" }),
}));
vi.mock("@/lib/collections/whatsapp-billing/party-send", () => ({
  sendBillingPartyDocument: (args: { toE164?: string }) => partySend(args),
}));
vi.mock("@/lib/whatsapp/meta-message-templates", () => ({
  getMetaMessageTemplateDefinition: async () => null,
  getMetaMessageTemplateDefinitionForWaba: async () => null,
}));

import { db } from "@/lib/db";
import { isPermissionDenied } from "@/lib/permissions/session-guard";
import {
  deleteBillingAutomationRecord,
  clearBillingQueueCache,
  ensureDefaultBillingTemplates,
  listBillingTemplateRecords,
  listBillingWorkspace,
  previewBillingBody,
  refreshBillingSelection,
  sendBillingReminder,
  sendBillingTestMessage,
  updateBillingContact,
} from "@/lib/collections/whatsapp-billing/service";
import { manualCycleKey } from "@/lib/collections/whatsapp-billing/schedule";
import {
  deleteWhatsAppBillingAutomation,
  loadWhatsAppBilling,
  loadWhatsAppBillingLogs,
  previewWhatsAppBilling,
  retryWhatsAppBillingMessage,
  runWhatsAppBillingAutomation,
  saveWhatsAppBillingAutomation,
  sendWhatsAppBillingOne,
  sendWhatsAppBillingTest,
  setWhatsAppBillingAutomationActive,
  updateWhatsAppBillingPhone,
} from "@/actions/whatsapp-billing";

const ROOT = join(process.cwd(), "supabase/migrations");
function migrationText(name: string) {
  return readFileSync(join(ROOT, name), "utf8");
}

function useActor(id: keyof typeof ACTORS) {
  ctx.actor = ACTORS[id];
  ctx.sessionDenied = false;
}

function useKeys(keys: PermissionKey[], tenantId = TENANT_A, bypass = false) {
  ctx.actor = {
    id: "U-CUSTOM",
    tenantId,
    userId: "user-custom",
    name: "Custom",
    keys: new Set(keys),
    bypass,
  };
  ctx.sessionDenied = false;
}

const sendInput = (receivableId: string, cycleKey = "manual:2026-10-23") => ({
  tenantId: TENANT_A,
  receivableId,
  templateId: "tpl-friendly",
  cycleKey,
  trigger: "manual" as const,
  triggeredBy: "Admin",
  createdBy: "user",
});

beforeEach(() => {
  memory.reset();
  // The queue and template reads are cached per tenant; start every test from an empty cache.
  clearBillingQueueCache();
  partySend.mockClear();
  useActor("U-FULL");
  vi.useFakeTimers();
  vi.setSystemTime(KARACHI_CLOCK.defaultNow);
  memory.rows.whatsAppBillingTemplate.push(billingTemplate());
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("SET — schema and service invariants", () => {
  it("SET-001 billing migrations define tables partial unique indexes and receivable opt-out", () => {
    const base = migrationText("20261022120000_whatsapp_billing.sql");
    const indexes = migrationText("20261023124441_whatsapp_billing_query_indexes.sql");
    expect(base).toContain('"WhatsAppBillingTemplate"');
    expect(base).toContain('"WhatsAppBillingAutomation"');
    expect(base).toContain('"WhatsAppBillingMessage"');
    expect(base).toContain('"doNotMessage"');
    expect(base).toMatch(/WhatsAppBillingMessage_cycle[\s\S]*WHERE "receivableId" IS NOT NULL/);
    expect(indexes).toContain("WhatsAppBillingMessage_tenant_receivable_created_idx");
  });

  it("SET-002 shared template migration removes per-tenant meta unique constraint", () => {
    const shared = migrationText("20261023140000_whatsapp_billing_shared_template.sql");
    expect(shared).toContain('DROP INDEX IF EXISTS public."WhatsAppBillingTemplate_meta"');
    expect(shared).toMatch(/CREATE INDEX IF NOT EXISTS "WhatsAppBillingTemplate_meta"/);
    expect(shared).not.toMatch(/CREATE UNIQUE INDEX[\s\S]*WhatsAppBillingTemplate_meta/);
    for (const template of DEFAULT_BILLING_TEMPLATES) {
      memory.rows.whatsAppBillingTemplate.push({
        ...billingTemplate({ id: `tpl-${template.name}`, name: template.name, metaTemplateName: template.metaTemplateName }),
      });
    }
    expect(memory.rows.whatsAppBillingTemplate.filter((r) => r.tenantId === TENANT_A)).toHaveLength(DEFAULT_BILLING_TEMPLATES.length + 1);
  });

  it("SET-003 identical reference numbers in two tenants do not collide", async () => {
    memory.rows.receivable.push(
      receivable("a", { referenceNo: "RCV-SHARED" }),
      receivable("b", { tenantId: TENANT_B, referenceNo: "RCV-SHARED" }),
    );
    const a = await listBillingWorkspace(TENANT_A, {});
    const b = await listBillingWorkspace(TENANT_B, {});
    expect(a.rows).toHaveLength(1);
    expect(b.rows).toHaveLength(1);
    expect(a.rows[0]?.invoiceNo).toBe("RCV-SHARED");
  });

  it("SET-004 automation delete leaves message history intact", async () => {
    memory.rows.whatsAppBillingAutomation.push({
      id: "rule-1",
      tenantId: TENANT_A,
      name: "Weekly",
      frequency: "weekly",
      weekday: 1,
      dayOfMonth: 1,
      timeOfDay: "09:00",
      timezone: "Asia/Karachi",
      audience: "selected",
      receivableIds: '["a1"]',
      filtersJson: "{}",
      templateId: "tpl-friendly",
      isActive: true,
      nextRunAt: null,
      lastRunAt: null,
    });
    memory.rows.whatsAppBillingMessage.push({
      id: "hist",
      tenantId: TENANT_A,
      receivableId: "a1",
      automationId: "rule-1",
      status: "sent",
      templateId: "tpl-friendly",
      cycleKey: "auto:2026-10-23",
      phone: "923001234567",
    });
    memory.rows.receivable.push(receivable("a1"));
    await deleteBillingAutomationRecord(TENANT_A, "rule-1", "Admin");
    expect(memory.rows.whatsAppBillingAutomation).toHaveLength(0);
    expect(memory.rows.whatsAppBillingMessage).toHaveLength(1);
    expect(memory.rows.whatsAppBillingMessage[0]?.automationId).toBe("rule-1");
  });

  it("SET-005 first template load on empty tenant seeds the four notice templates", async () => {
    memory.rows.whatsAppBillingTemplate.length = 0;
    await listBillingTemplateRecords(TENANT_A);
    const names = memory.rows.whatsAppBillingTemplate
      .filter((row) => row.tenantId === TENANT_A)
      .map((row) => row.name)
      .sort();
    expect(names).toEqual(["First Notice", "Friendly reminder", "Invoice PDF", "Overdue notice"]);
    memory.rows.whatsAppBillingTemplate.length = 0;
    await Promise.all([
      ensureDefaultBillingTemplates(TENANT_A),
      ensureDefaultBillingTemplates(TENANT_A),
      listBillingTemplateRecords(TENANT_A),
    ]);
    expect(memory.rows.whatsAppBillingTemplate.filter((row) => row.tenantId === TENANT_A)).toHaveLength(4);
  });

  it("SET-006 legacy Meta template names normalize to erp_party_document", async () => {
    memory.rows.whatsAppBillingTemplate.length = 0;
    for (const [index, legacy] of LEGACY_BILLING_META_TEMPLATES.entries()) {
      memory.rows.whatsAppBillingTemplate.push(
        billingTemplate({
          id: `legacy-${index}`,
          name: DEFAULT_BILLING_TEMPLATES[index]?.name ?? "Friendly reminder",
          metaTemplateName: legacy,
        }),
      );
    }
    const templates = await listBillingTemplateRecords(TENANT_A);
    expect(templates.find((row) => row.name === "First Notice")?.metaTemplateName).toBe(BILLING_FIRST_NOTICE_TEMPLATE_NAME);
    expect(templates.filter((row) => row.name !== "First Notice" && row.name !== "Invoice PDF").every((row) => row.metaTemplateName === BILLING_PARTY_TEMPLATE_NAME)).toBe(true);
    expect(templates.map((row) => row.name).sort()).toEqual(["First Notice", "Friendly reminder", "Invoice PDF", "Overdue notice"]);
  });

  it("renames a stored Final notice row to First Notice", async () => {
    memory.rows.whatsAppBillingTemplate.length = 0;
    memory.rows.whatsAppBillingTemplate.push(
      billingTemplate({ id: "tpl-final", name: "Final notice", metaTemplateName: "erp_party_document", isDefault: false }),
    );
    const templates = await listBillingTemplateRecords(TENANT_A);
    // Only Invoice PDF is added for companies that already have notices.
    expect(templates.map((row) => row.name)).toEqual(["First Notice", "Invoice PDF"]);
    expect(templates[0]?.id).toBe("tpl-final");
    expect(templates[0]?.metaTemplateName).toBe(BILLING_FIRST_NOTICE_TEMPLATE_NAME);
  });

  it("SET-007 partial template set is not auto-filled, except for the Invoice PDF backfill", async () => {
    memory.rows.whatsAppBillingTemplate = [billingTemplate({ id: "only-one" })];
    const templates = await listBillingTemplateRecords(TENANT_A);
    expect(templates).toHaveLength(2);
    expect(templates.some((row) => row.name === "Invoice PDF")).toBe(true);
    await listBillingTemplateRecords(TENANT_A);
    expect(memory.rows.whatsAppBillingTemplate.filter((row) => row.name === "Invoice PDF")).toHaveLength(1);
  });

  it("SET-008 void and merged collection invoices skipped for queue invoice number", async () => {
    memory.rows.receivable.push(receivable("inv"));
    memory.rows.collectionInvoice.push(
      { id: "v", tenantId: TENANT_A, receivableId: "inv", invoiceNo: "VOID-1", status: "void", createdAt: "2026-10-01T00:00:00.000Z", mergedIntoId: null },
      { id: "m", tenantId: TENANT_A, receivableId: "inv", invoiceNo: "MERGED-1", status: "final", createdAt: "2026-10-02T00:00:00.000Z", mergedIntoId: "other" },
      { id: "ok", tenantId: TENANT_A, receivableId: "inv", invoiceNo: "COL-OK", status: "final", createdAt: "2026-10-03T00:00:00.000Z", mergedIntoId: null },
    );
    const row = (await listBillingWorkspace(TENANT_A, {})).rows[0];
    expect(row?.invoiceNo).toBe("COL-OK");
    expect(row?.hasCollectionInvoice).toBe(true);
  });

  it("SET-009 overpaid receivable is excluded from queue and send", async () => {
    memory.rows.receivable.push(receivable("over", { amountTotal: 100, amountPaid: 150 }));
    expect((await listBillingWorkspace(TENANT_A, {})).rows).toHaveLength(0);
    const result = await sendBillingReminder(sendInput("over"));
    expect(result.status).toBe("skipped");
    expect(partySend).not.toHaveBeenCalled();
    expect(memory.rows.whatsAppBillingMessage).toHaveLength(0);
  });

  it("SET-010 queue reflects receivable balance after Collections update", async () => {
    memory.rows.receivable.push(receivable("live", { amountPaid: 0 }));
    expect((await listBillingWorkspace(TENANT_A, {})).rows[0]?.balance).toBe(5000);
    memory.rows.receivable[0]!.amountPaid = 4500;
    expect((await listBillingWorkspace(TENANT_A, {})).rows[0]?.balance).toBe(500);
  });

  it("SET-011 contact updates audit without touching financial columns", async () => {
    memory.rows.receivable.push(receivable("c1", { amountTotal: 9000, amountPaid: 100 }));
    await updateBillingContact(TENANT_A, "c1", "03009998877", true, "Admin");
    await updateBillingContact(TENANT_A, "c1", "03001112233", false, "Staff");
    const row = memory.rows.receivable.find((r) => r.id === "c1");
    expect(row).toMatchObject({ amountTotal: 9000, amountPaid: 100, doNotMessage: false, contactPhone: "+923001112233" });
    expect(memory.rows.auditEvent.filter((e) => e.action === "update_phone")).toHaveLength(2);
  });

  it("SET-012 epsilon cutoff at 0.005 for queue and send guard", async () => {
    memory.rows.receivable = [
      receivable("a", { amountTotal: 100, amountPaid: 99.9951 }),
      receivable("b", { amountTotal: 100, amountPaid: 99.995 }),
      receivable("c", { amountTotal: 100, amountPaid: 99.9949 }),
    ];
    const ids = (await listBillingWorkspace(TENANT_A, {})).rows.map((r) => r.id);
    expect(ids).toEqual(["c"]);
    expect((await sendBillingReminder(sendInput("b"))).status).toBe("skipped");
    expect((await sendBillingReminder(sendInput("c"))).status).toBe("sent");
  });

  it("SET-013 concurrent same-cycle send allows at most one provider post", async () => {
    memory.rows.receivable.push(receivable("race"));
    const input = sendInput("race", "manual:race-cycle");
    const results = await Promise.all([sendBillingReminder(input), sendBillingReminder(input)]);
    expect(results.filter((r) => r.status === "sent")).toHaveLength(1);
    expect(results.filter((r) => r.status === "skipped")).toHaveLength(1);
    expect(partySend).toHaveBeenCalledTimes(1);
    expect(memory.rows.whatsAppBillingMessage).toHaveLength(1);
  });

  it("SET-014 independent test sends with null receivableId and unique cycle keys", async () => {
    const one = await sendBillingTestMessage({
      tenantId: TENANT_A,
      templateId: "tpl-friendly",
      phone: "03001234567",
      actor: "Admin",
      createdBy: "user",
    });
    const two = await sendBillingTestMessage({
      tenantId: TENANT_A,
      templateId: "tpl-friendly",
      phone: "03007654321",
      actor: "Admin",
      createdBy: "user",
    });
    expect(one.status).toBe("sent");
    expect(two.status).toBe("sent");
    const tests = memory.rows.whatsAppBillingMessage.filter((m) => m.receivableId == null);
    expect(tests).toHaveLength(2);
    expect(new Set(tests.map((m) => m.cycleKey)).size).toBe(2);
  });

  it("SET-017 unknown WhatsApp status falls back to not_sent in queue", async () => {
    memory.rows.receivable.push(receivable("u1"));
    memory.rows.whatsAppBillingMessage.push({
      id: "m1",
      tenantId: TENANT_A,
      receivableId: "u1",
      status: "mystery_status",
      createdAt: "2026-10-20T00:00:00.000Z",
      sentAt: null,
      templateId: "tpl-friendly",
      cycleKey: "x",
      phone: "923001234567",
    });
    const row = (await listBillingWorkspace(TENANT_A, {})).rows[0];
    expect(row?.whatsappStatus).toBe("not_sent");
  });

  it("SET-018 missing schema surfaces schemaReady false without throwing", async () => {
    vi.spyOn(db.whatsAppBillingTemplate, "findMany").mockRejectedValueOnce(new Error("PGRST205 schema cache"));
    const workspace = await listBillingWorkspace(TENANT_A, {});
    expect(workspace.schemaReady).toBe(false);
    expect(workspace.templates).toEqual([]);
  });

  it("SET-019 workspace recovers schemaReady after schema repair", async () => {
    let failOnce = true;
    vi.spyOn(db.whatsAppBillingTemplate, "findMany").mockImplementation((async (opts) => {
      if (failOnce) {
        failOnce = false;
        throw new Error("PGRST205");
      }
      return billingDbMockExports().db.whatsAppBillingTemplate.findMany(opts);
    }) as typeof db.whatsAppBillingTemplate.findMany);
    expect((await listBillingWorkspace(TENANT_A, {})).schemaReady).toBe(false);
    // A repaired schema is seen by the next request, so drop the cached failure first.
    clearBillingQueueCache(TENANT_A);
    expect((await listBillingWorkspace(TENANT_A, {})).schemaReady).toBe(true);
  });

  it("SET-020 test sends post to harness recipient not production customer numbers", async () => {
    memory.rows.receivable.push(receivable("cust", { contactPhone: "03005556677" }));
    await sendBillingTestMessage({
      tenantId: TENANT_A,
      templateId: "tpl-friendly",
      phone: "03001234567",
      actor: "QA",
      createdBy: "user",
    });
    expect(partySend).toHaveBeenCalledTimes(1);
    const args = partySend.mock.calls[0]?.[0];
    expect(args?.toE164).toBe("+923001234567");
    expect(args?.toE164).not.toBe("+923005556677");
  });
});

describe("ACL — permissions and tenant isolation", () => {
  beforeEach(() => {
    memory.rows.receivable.push(receivable("a1"), receivable("b1", { tenantId: TENANT_B }));
    memory.rows.whatsAppBillingTemplate.push(billingTemplate({ id: "tpl-b", tenantId: TENANT_B }));
    memory.rows.whatsAppBillingMessage.push({
      id: "msg-fail",
      tenantId: TENANT_A,
      receivableId: "a1",
      status: "failed",
      templateId: "tpl-friendly",
      cycleKey: "manual:2026-10-22",
      phone: "923001234567",
    });
  });

  it("ACL-001 exported actions deny when session permissions are missing", async () => {
    ctx.sessionDenied = true;
    await expect(loadWhatsAppBilling({})).rejects.toSatisfy(isPermissionDenied);
    await expect(sendWhatsAppBillingOne({ receivableId: "a1", templateId: "tpl-friendly", cycleKey: "x" })).rejects.toSatisfy(
      isPermissionDenied,
    );
  });

  it("ACL-002 loadWhatsAppBilling denies without collections.whatsapp.view", async () => {
    useKeys(["collections.receivables.view" as PermissionKey]);
    await expect(loadWhatsAppBilling({})).rejects.toSatisfy(isPermissionDenied);
  });

  it("ACL-003 loadWhatsAppBilling denies without collections.receivables.view", async () => {
    useKeys(["collections.whatsapp.view" as PermissionKey]);
    await expect(loadWhatsAppBilling({})).rejects.toSatisfy(isPermissionDenied);
  });

  it("ACL-005 view-only user cannot sendWhatsAppBillingOne", async () => {
    useActor("U-VIEW");
    await expect(
      sendWhatsAppBillingOne({ receivableId: "a1", templateId: "tpl-friendly", cycleKey: manualCycleKey(new Date()) }),
    ).rejects.toSatisfy(isPermissionDenied);
    expect(memory.rows.whatsAppBillingMessage.filter((m) => m.status === "queued")).toHaveLength(0);
  });

  it("ACL-006 view-only user cannot update preview or test actions", async () => {
    useActor("U-VIEW");
    await expect(updateWhatsAppBillingPhone("a1", "03009998877", false)).rejects.toSatisfy(isPermissionDenied);
    await expect(previewWhatsAppBilling("a1", "tpl-friendly")).rejects.toSatisfy(isPermissionDenied);
    await expect(sendWhatsAppBillingTest("tpl-friendly", "03001234567")).rejects.toSatisfy(isPermissionDenied);
  });

  it("ACL-007 view-only user cannot mutate automations", async () => {
    useActor("U-VIEW");
    await expect(
      saveWhatsAppBillingAutomation({
        name: "X",
        frequency: "weekly",
        weekday: 1,
        dayOfMonth: 1,
        timeOfDay: "09:00",
        timezone: "Asia/Karachi",
        audience: "selected",
        receivableIds: ["a1"],
        filters: {},
        templateId: "tpl-friendly",
        isActive: true,
      }),
    ).rejects.toSatisfy(isPermissionDenied);
    await expect(setWhatsAppBillingAutomationActive("rule", false)).rejects.toSatisfy(isPermissionDenied);
    await expect(deleteWhatsAppBillingAutomation("rule")).rejects.toSatisfy(isPermissionDenied);
    await expect(runWhatsAppBillingAutomation("rule")).rejects.toSatisfy(isPermissionDenied);
  });

  it("ACL-010 automation-only user cannot send or test", async () => {
    useActor("U-AUTO");
    await expect(
      sendWhatsAppBillingOne({ receivableId: "a1", templateId: "tpl-friendly", cycleKey: manualCycleKey(new Date()) }),
    ).rejects.toSatisfy(isPermissionDenied);
    await expect(sendWhatsAppBillingTest("tpl-friendly", "03001234567")).rejects.toSatisfy(isPermissionDenied);
  });

  it("ACL-011 send-only user cannot save or run automations", async () => {
    useActor("U-SEND");
    await expect(
      saveWhatsAppBillingAutomation({
        name: "X",
        frequency: "weekly",
        weekday: 1,
        dayOfMonth: 1,
        timeOfDay: "09:00",
        timezone: "Asia/Karachi",
        audience: "selected",
        receivableIds: ["a1"],
        filters: {},
        templateId: "tpl-friendly",
        isActive: true,
      }),
    ).rejects.toSatisfy(isPermissionDenied);
    await expect(runWhatsAppBillingAutomation("rule")).rejects.toSatisfy(isPermissionDenied);
  });

  it("ACL-012 tenant B receivable is skipped on send from tenant A session", async () => {
    useActor("U-SEND");
    const result = await sendWhatsAppBillingOne({
      receivableId: "b1",
      templateId: "tpl-friendly",
      cycleKey: manualCycleKey(new Date()),
    });
    expect(result.status).toBe("skipped");
    expect(memory.rows.whatsAppBillingMessage.filter((m) => m.receivableId === "b1")).toHaveLength(0);
  });

  it("ACL-013 tenant B template on tenant A receivable fails closed", async () => {
    useActor("U-SEND");
    const result = await sendWhatsAppBillingOne({
      receivableId: "a1",
      templateId: "tpl-b",
      cycleKey: manualCycleKey(new Date()),
    });
    expect(result.status).toBe("failed");
    expect(partySend).not.toHaveBeenCalled();
  });

  it("ACL-014 foreign automation id is rejected on run", async () => {
    memory.rows.whatsAppBillingAutomation.push({
      id: "rule-b",
      tenantId: TENANT_B,
      name: "B",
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
    useActor("U-AUTO");
    await expect(runWhatsAppBillingAutomation("rule-b")).rejects.toThrow();
  });

  it("ACL-015 retry on tenant B message fails closed", async () => {
    memory.rows.whatsAppBillingMessage.push({
      id: "msg-b",
      tenantId: TENANT_B,
      receivableId: "b1",
      status: "failed",
      templateId: "tpl-b",
      cycleKey: "manual:2026-10-22",
      phone: "923001234567",
    });
    useActor("U-SEND");
    const result = await retryWhatsAppBillingMessage("msg-b");
    expect(result.status).toBe("failed");
  });

  it("ACL-016 tenant A queue never returns tenant B rows even with broad search", async () => {
    useActor("U-VIEW");
    memory.rows.receivable.push(receivable("b-search", { tenantId: TENANT_B, partyName: "UniqueBParty" }));
    const data = await loadWhatsAppBilling({ q: "UniqueBParty" });
    expect(data.rows.some((row) => row.id === "b-search")).toBe(false);
    expect(data.rows.every((row) => row.id !== "b1")).toBe(true);
  });

  it("ACL-017 server re-checks send permission after keys are revoked", async () => {
    useActor("U-SEND");
    ctx.actor.keys.delete("collections.whatsapp.send" as PermissionKey);
    await expect(
      sendWhatsAppBillingOne({ receivableId: "a1", templateId: "tpl-friendly", cycleKey: manualCycleKey(new Date()) }),
    ).rejects.toSatisfy(isPermissionDenied);
  });

  it("ACL-018 superadmin bypass still cannot act on tenant B receivable", async () => {
    useKeys(
      ["collections.receivables.view", "collections.whatsapp.view", "collections.whatsapp.send"] as PermissionKey[],
      TENANT_A,
      true,
    );
    const result = await sendWhatsAppBillingOne({
      receivableId: "b1",
      templateId: "tpl-friendly",
      cycleKey: manualCycleKey(new Date()),
    });
    expect(result.status).toBe("skipped");
  });

  it("ACL-020 view-only user can export billing history", async () => {
    useActor("U-VIEW");
    memory.rows.whatsAppBillingMessage.push({
      id: "log-1",
      tenantId: TENANT_A,
      receivableId: "a1",
      status: "sent",
      templateId: "tpl-friendly",
      cycleKey: "manual:2026-10-22",
      phone: "923001234567",
      partyName: "Noor",
      invoiceNo: "RCV-a1",
      balanceAmount: 5000,
      createdAt: "2026-10-22T10:00:00.000Z",
      sentAt: "2026-10-22T10:00:00.000Z",
      error: "",
      triggeredBy: "Admin",
    });
    const log = await loadWhatsAppBillingLogs({ exportAll: true });
    expect(log.rows.length).toBeGreaterThan(0);
    expect(log.total).toBeGreaterThan(0);
  });

  it("ACL-021 client canSend flags are not part of server action inputs", async () => {
    useActor("U-VIEW");
    const forged = {
      receivableId: "a1",
      templateId: "tpl-friendly",
      cycleKey: manualCycleKey(new Date()),
      canSend: true,
      canAutomate: true,
    };
    await expect(sendWhatsAppBillingOne(forged as Parameters<typeof sendWhatsAppBillingOne>[0])).rejects.toSatisfy(
      isPermissionDenied,
    );
  });
});

describe("QUE — queue eligibility KPIs and resolution", () => {
  it("QUE-001 soft-deleted receivable absent from queue and send", async () => {
    memory.rows.receivable.push(receivable("gone", { deletedAt: "2026-01-01T00:00:00.000Z" }));
    expect((await listBillingWorkspace(TENANT_A, {})).rows).toHaveLength(0);
    expect((await sendBillingReminder(sendInput("gone"))).status).toBe("skipped");
  });

  it("QUE-002 paid and written_off receivables excluded", async () => {
    memory.rows.receivable.push(
      receivable("paid", { status: "paid", amountPaid: 5000 }),
      receivable("wo", { status: "written_off" }),
    );
    expect((await listBillingWorkspace(TENANT_A, {})).rows).toHaveLength(0);
  });

  it("QUE-003 zero-balance pending receivable excluded from queue KPIs", async () => {
    memory.rows.receivable.push(receivable("zero", { amountPaid: 5000 }));
    const workspace = await listBillingWorkspace(TENANT_A, {});
    expect(workspace.rows).toHaveLength(0);
    expect(workspace.summary.outstanding).toBe(0);
  });

  it("QUE-004 open collection statuses remain eligible with positive balance", async () => {
    const statuses = ["pending", "invoice_ready", "sent", "under_process", "disputed"];
    memory.rows.receivable = statuses.map((status) => receivable(`s-${status}`, { status }));
    const ids = (await listBillingWorkspace(TENANT_A, {})).rows.map((r) => r.id).sort();
    expect(ids).toEqual(statuses.map((status) => `s-${status}`).sort());
  });

  it("QUE-005 receivable with 0.005 outstanding is excluded", async () => {
    memory.rows.receivable.push(receivable("eps", { amountTotal: 100, amountPaid: 99.995 }));
    expect((await listBillingWorkspace(TENANT_A, {})).rows).toHaveLength(0);
  });

  it("QUE-006 receivable with 0.006 outstanding is included", async () => {
    memory.rows.receivable.push(receivable("open", { amountTotal: 100, amountPaid: 99.994 }));
    const row = (await listBillingWorkspace(TENANT_A, {})).rows[0];
    expect(row?.balance).toBeCloseTo(0.006, 5);
    expect(row?.selectable).toBe(true);
  });

  it("QUE-007 newest unmerged collection invoice wins on equal timestamps", async () => {
    memory.rows.receivable.push(receivable("tie"));
    memory.rows.collectionInvoice.push(
      { id: "i1", tenantId: TENANT_A, receivableId: "tie", invoiceNo: "FIRST", status: "final", createdAt: "2026-10-10T11:00:00.000Z", mergedIntoId: null },
      { id: "i2", tenantId: TENANT_A, receivableId: "tie", invoiceNo: "SECOND", status: "final", createdAt: "2026-10-10T12:00:00.000Z", mergedIntoId: null },
    );
    const preview = await previewBillingBody(TENANT_A, "tie", "tpl-friendly");
    expect(preview.documentFileName).toContain("SECOND");
  });

  it("QUE-008 only void or merged invoices fall back to reference payment request", async () => {
    memory.rows.receivable.push(receivable("ref"));
    memory.rows.collectionInvoice.push(
      { id: "v", tenantId: TENANT_A, receivableId: "ref", invoiceNo: "VOID", status: "void", createdAt: "2026-10-01T00:00:00.000Z", mergedIntoId: null },
      { id: "m", tenantId: TENANT_A, receivableId: "ref", invoiceNo: "MERGED", status: "final", createdAt: "2026-10-02T00:00:00.000Z", mergedIntoId: "x" },
    );
    const row = (await listBillingWorkspace(TENANT_A, {})).rows[0];
    expect(row?.invoiceNo).toBe("RCV-ref");
    expect(row?.hasCollectionInvoice).toBe(false);
    const preview = await previewBillingBody(TENANT_A, "ref", "tpl-friendly");
    expect(preview.documentLabel).toBe("Payment request");
  });

  it("QUE-009 latest collection invoice drives preview filename", async () => {
    memory.rows.receivable.push(receivable("col"));
    memory.rows.collectionInvoice.push({
      id: "ok",
      tenantId: TENANT_A,
      receivableId: "col",
      invoiceNo: "COL-900",
      status: "final",
      createdAt: "2026-10-03T00:00:00.000Z",
      mergedIntoId: null,
    });
    const preview = await previewBillingBody(TENANT_A, "col", "tpl-friendly");
    expect(preview.documentFileName).toContain("COL-900");
  });

  it("QUE-010 send re-resolves document after collection invoice voided", async () => {
    memory.rows.receivable.push(receivable("dyn"));
    memory.rows.collectionInvoice.push({
      id: "live",
      tenantId: TENANT_A,
      receivableId: "dyn",
      invoiceNo: "LIVE-1",
      status: "final",
      createdAt: "2026-10-01T00:00:00.000Z",
      mergedIntoId: null,
    });
    await previewBillingBody(TENANT_A, "dyn", "tpl-friendly");
    memory.rows.collectionInvoice[0]!.status = "void";
    memory.rows.collectionInvoice.push({
      id: "next",
      tenantId: TENANT_A,
      receivableId: "dyn",
      invoiceNo: "LIVE-2",
      status: "final",
      createdAt: "2026-10-02T00:00:00.000Z",
      mergedIntoId: null,
    });
    await sendBillingReminder(sendInput("dyn"));
    expect(memory.rows.whatsAppBillingMessage[0]?.invoiceNo).toBe("LIVE-2");
  });

  it("QUE-011 missing reference uses party-based payment request without crash", async () => {
    memory.rows.receivable.push(receivable("bare", { referenceNo: "" }));
    const preview = await previewBillingBody(TENANT_A, "bare", "tpl-friendly");
    expect(preview.documentLabel).toBe("Payment request");
    expect(preview.documentFileName).toMatch(/\.pdf$/);
  });

  it("QUE-012 no message rows shows not_sent without inserting rows", async () => {
    memory.rows.receivable.push(receivable("fresh"));
    const before = memory.rows.whatsAppBillingMessage.length;
    const row = (await listBillingWorkspace(TENANT_A, {})).rows[0];
    expect(row?.whatsappStatus).toBe("not_sent");
    expect(row?.lastSentAt).toBeNull();
    expect(memory.rows.whatsAppBillingMessage.length).toBe(before);
  });

  it("QUE-013 queue shows stored delivery statuses", async () => {
    const statuses = ["queued", "sent", "delivered", "read", "failed"] as const;
    for (const status of statuses) {
      const id = `r-${status}`;
      memory.rows.receivable.push(receivable(id));
      memory.rows.whatsAppBillingMessage.push({
        id: `m-${status}`,
        tenantId: TENANT_A,
        receivableId: id,
        status,
        sentAt: "2026-10-20T10:00:00.000Z",
        createdAt: "2026-10-20T10:00:00.000Z",
        templateId: "tpl-friendly",
        cycleKey: `c-${status}`,
        phone: "923001234567",
      });
    }
    const workspace = await listBillingWorkspace(TENANT_A, {});
    for (const status of statuses) {
      expect(workspace.rows.find((r) => r.id === `r-${status}`)?.whatsappStatus).toBe(status);
    }
  });

  it("QUE-014 equal createdAt messages use stable first-seen tie-break", async () => {
    memory.rows.receivable.push(receivable("tie-msg"));
    const stamp = "2026-10-15T10:00:00.000Z";
    memory.rows.whatsAppBillingMessage.push(
      {
        id: "m-a",
        tenantId: TENANT_A,
        receivableId: "tie-msg",
        status: "sent",
        createdAt: stamp,
        sentAt: stamp,
        templateId: "tpl-friendly",
        cycleKey: "cycle-a",
        phone: "923001234567",
      },
      {
        id: "m-b",
        tenantId: TENANT_A,
        receivableId: "tie-msg",
        status: "failed",
        createdAt: stamp,
        sentAt: stamp,
        templateId: "tpl-friendly",
        cycleKey: "cycle-b",
        phone: "923001234567",
      },
    );
    const first = (await listBillingWorkspace(TENANT_A, {})).rows[0]?.whatsappStatus;
    const second = (await listBillingWorkspace(TENANT_A, {})).rows[0]?.whatsappStatus;
    expect(first).toBe(second);
    expect(first).toBe("sent");
  });

  it("QUE-015 legacy unknown status maps to not_sent", async () => {
    memory.rows.receivable.push(receivable("legacy"));
    memory.rows.whatsAppBillingMessage.push({
      id: "legacy-m",
      tenantId: TENANT_A,
      receivableId: "legacy",
      status: "legacy_state",
      createdAt: "2026-10-01T00:00:00.000Z",
      templateId: "tpl-friendly",
      cycleKey: "x",
      phone: "923001234567",
    });
    expect((await listBillingWorkspace(TENANT_A, {})).rows[0]?.whatsappStatus).toBe("not_sent");
  });

  it("QUE-016 valid Pakistan Saudi and E.164 mobiles are selectable", async () => {
    memory.rows.receivable.push(
      receivable("pk", { contactPhone: "03001234567" }),
      receivable("sa", { contactPhone: "0512345678" }),
      receivable("e164", { contactPhone: "+966512345678" }),
    );
    const rows = (await listBillingWorkspace(TENANT_A, {})).rows;
    expect(rows.every((r) => r.selectable)).toBe(true);
  });

  it("QUE-017 invalid phone rows visible but blocked with reasons", async () => {
    memory.rows.receivable.push(
      receivable("land", { contactPhone: "0421234567" }),
      receivable("bad", { contactPhone: "12345" }),
      receivable("blank", { contactPhone: "" }),
      receivable("letters", { contactPhone: "abc" }),
    );
    const rows = (await listBillingWorkspace(TENANT_A, {})).rows;
    expect(rows).toHaveLength(4);
    expect(rows.every((r) => r.selectable)).toBe(true);
    expect(rows.every((r) => !r.phoneOk)).toBe(true);
    expect(rows.find((r) => r.id === "blank")?.phoneProblem).toBe("missing");
    expect(rows.find((r) => r.id === "land")?.phoneProblem).toBe("invalid");
  });

  it("QUE-018 opted-out receivable is visible but not selectable", async () => {
    memory.rows.receivable.push(receivable("opt", { doNotMessage: true }));
    const row = (await listBillingWorkspace(TENANT_A, {})).rows[0];
    expect(row?.selectable).toBe(false);
    expect(row?.doNotMessage).toBe(true);
  });

  it("QUE-019 Karachi due ages for yesterday today and tomorrow", async () => {
    memory.rows.receivable.push(
      receivable("y", { dueDate: "2026-10-22" }),
      receivable("t", { dueDate: "2026-10-23" }),
      receivable("tm", { dueDate: "2026-10-24" }),
    );
    const workspace = await listBillingWorkspace(TENANT_A, {});
    expect(workspace.rows.find((r) => r.id === "y")?.ageDays).toBe(1);
    expect(workspace.rows.find((r) => r.id === "t")?.ageDays).toBe(0);
    expect(workspace.rows.find((r) => r.id === "tm")?.ageDays).toBe(0);
    expect(workspace.summary.overdueCount).toBe(1);
  });

  it("QUE-020 missing due date yields age zero", async () => {
    memory.rows.receivable.push(receivable("nodue", { dueDate: null }));
    const row = (await listBillingWorkspace(TENANT_A, {})).rows[0];
    expect(row?.ageDays).toBe(0);
    const filtered = await listBillingWorkspace(TENANT_A, { period: "custom", from: "2026-10-01", to: "2026-10-31" });
    expect(filtered.rows).toHaveLength(0);
  });

  it("QUE-021 overdue boundary follows Karachi midnight not host timezone", async () => {
    memory.rows.receivable.push(receivable("due", { dueDate: "2026-10-22" }));
    vi.setSystemTime(KARACHI_CLOCK.endOfOct22);
    expect((await listBillingWorkspace(TENANT_A, {})).rows[0]?.ageDays).toBe(0);
    vi.setSystemTime(KARACHI_CLOCK.startOfOct23);
    expect((await listBillingWorkspace(TENANT_A, {})).rows[0]?.ageDays).toBe(1);
  });

  it("QUE-022 KPIs aggregate full filtered set beyond page slice", async () => {
    memory.rows.receivable = [
      ...Array.from({ length: 50 }, (_, i) => receivable(`ok-${i}`)),
      ...Array.from({ length: 10 }, (_, i) => receivable(`bad-${i}`, { doNotMessage: true })),
    ];
    const workspace = await listBillingWorkspace(TENANT_A, { pageSize: 15 });
    expect(workspace.rows).toHaveLength(15);
    expect(workspace.summary.readyCount).toBe(50);
    expect(workspace.summary.blockedCount).toBe(10);
  });

  it("QUE-023 opted-out overdue counts in needs attention not ready", async () => {
    memory.rows.receivable.push(receivable("opt-over", { doNotMessage: true, dueDate: "2026-09-01" }));
    const summary = (await listBillingWorkspace(TENANT_A, {})).summary;
    expect(summary.overdueCount).toBe(1);
    expect(summary.readyCount).toBe(0);
    expect(summary.blockedCount).toBe(1);
  });

  it("QUE-024 large balances sum without NaN in KPIs", async () => {
    memory.rows.receivable.push(
      receivable("big", { amountTotal: 99_999_999_999.99, amountPaid: 0.01 }),
      receivable("frac", { amountTotal: 1000.005, amountPaid: 0 }),
    );
    const summary = (await listBillingWorkspace(TENANT_A, {})).summary;
    expect(Number.isFinite(summary.outstanding)).toBe(true);
    expect(summary.outstanding).toBeCloseTo(99_999_999_999.99 - 0.01 + 1000.005, 2);
  });

  it("QUE-025 refreshBillingSelection reflects updated receivable balance", async () => {
    memory.rows.receivable.push(receivable("live", { amountPaid: 0 }));
    const before = await refreshBillingSelection(TENANT_A, ["live"]);
    expect(before[0]?.balance).toBe(5000);
    memory.rows.receivable[0]!.amountPaid = 4000;
    const after = await refreshBillingSelection(TENANT_A, ["live"]);
    expect(after[0]?.balance).toBe(1000);
  });

  it("QUE-028 tenant A queue never shows tenant B message timestamps", async () => {
    memory.rows.receivable.push(receivable("a"), receivable("b", { tenantId: TENANT_B }));
    memory.rows.whatsAppBillingMessage.push(
      {
        id: "ma",
        tenantId: TENANT_A,
        receivableId: "a",
        status: "sent",
        sentAt: "2026-10-01T00:00:00.000Z",
        createdAt: "2026-10-01T00:00:00.000Z",
        templateId: "tpl-friendly",
        cycleKey: "a",
        phone: "923001234567",
      },
      {
        id: "mb",
        tenantId: TENANT_B,
        receivableId: "b",
        status: "read",
        sentAt: "2026-10-22T00:00:00.000Z",
        createdAt: "2026-10-22T00:00:00.000Z",
        templateId: "tpl-friendly",
        cycleKey: "b",
        phone: "923001234567",
      },
    );
    const row = (await listBillingWorkspace(TENANT_A, {})).rows.find((r) => r.id === "a");
    expect(row?.whatsappStatus).toBe("sent");
    expect(row?.lastSentAt).toBe("2026-10-01T00:00:00.000Z");
  });
});
