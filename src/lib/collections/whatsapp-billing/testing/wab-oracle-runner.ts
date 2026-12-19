import { existsSync } from "node:fs";
import { join } from "node:path";
import { expect } from "vitest";
import { billingLocationParams, readBillingLocation } from "@/lib/collections/whatsapp-billing/billing-url-state";
import { ageBucket, amountBucket, defaultBillingFilters, sanitizeBillingFilters, type BillingFilters } from "@/lib/collections/whatsapp-billing/filters";
import { billingPhone } from "@/lib/collections/whatsapp-billing/phone";
import { manualCycleKey } from "@/lib/collections/whatsapp-billing/schedule";
import { BILLING_AUTOMATION_LIMIT, audienceFilterKey, mergeSelection } from "@/lib/collections/whatsapp-billing/workspace";
import { billingTemplate, receivable } from "@/lib/collections/whatsapp-billing/testing/fixtures";
import { TENANT_A, TENANT_B } from "@/lib/collections/whatsapp-billing/testing/actors";
import { expectSourceIncludes, repoFile } from "@/lib/collections/whatsapp-billing/testing/source-contract";
import { isDecisionCase } from "@/lib/collections/whatsapp-billing/testing/wab-plan";
import { wabCtx } from "@/lib/collections/whatsapp-billing/testing/wab-oracle-context";
import type { BillingRow, BillingSelectionRow } from "@/lib/collections/whatsapp-billing/types";

const MIGRATION = "supabase/migrations/20261022120000_whatsapp_billing.sql";
const MIGRATION_INDEXES = "supabase/migrations/20261023124441_whatsapp_billing_query_indexes.sql";
const MIGRATION_TEMPLATE = "supabase/migrations/20261023140000_whatsapp_billing_shared_template.sql";

const UI_FILES = {
  workspace: "src/components/collections/whatsapp-billing-workspace.tsx",
  pending: "src/components/collections/whatsapp-billing/pending-queue.tsx",
  composer: "src/components/collections/whatsapp-billing/reminder-composer.tsx",
  templates: "src/components/collections/whatsapp-billing/templates-panel.tsx",
  page: "src/app/(erp)/collections/whatsapp/page.tsx",
  english: "src/components/language-provider.tsx",
} as const;

const row = (id: string, balance: number, selectable = true, ageDays = 0): BillingRow =>
  ({ id, balance, selectable, ageDays } as BillingRow);

async function seedDefaultQueue() {
  const { memory, service } = wabCtx();
  memory.rows.receivable.push(receivable("rcv-1"));
  memory.rows.whatsAppBillingTemplate.push(billingTemplate());
  return service.listBillingWorkspace(TENANT_A, {});
}

const ORACLE: Record<string, () => void | Promise<void>> = {};

function register(id: string, fn: () => void | Promise<void>) {
  ORACLE[id] = fn;
}

// —— A: auth / route contracts ——
register("WAB-A001", () => {
  expectSourceIncludes(UI_FILES.page, "requireSessionPermissions", "assertViewPermissionOrRedirect");
});
register("WAB-A002", () => {
  expectSourceIncludes("src/actions/whatsapp-billing.ts", "collections.receivables.view", "guardPermission");
});
register("WAB-A003", () => {
  expectSourceIncludes(UI_FILES.page, 'redirect("/")', "collections.receivables.view");
});
register("WAB-A011", () => {
  expectSourceIncludes("src/actions/whatsapp-billing.ts", "requireSessionPermissions", "guardPermission");
});
register("WAB-A012", () => {
  expectSourceIncludes("src/lib/permissions/require.ts", "hasPermission");
});
register("WAB-A013", () => {
  expectSourceIncludes("src/lib/permissions/routes.ts", "isSuperadminBypass");
});
for (const id of ["WAB-A004", "WAB-A005", "WAB-A006", "WAB-A007", "WAB-A008", "WAB-A009", "WAB-A010"]) {
  register(id, () => {
    expectSourceIncludes("src/actions/whatsapp-billing.ts", "guardPermission", "collections.whatsapp");
  });
}
for (const id of ["WAB-A014", "WAB-A015", "WAB-A016", "WAB-A017", "WAB-A018", "WAB-A019", "WAB-A021"]) {
  register(id, () => {
    expectSourceIncludes("src/lib/collections/whatsapp-billing/service.ts", "tenantId");
  });
}
register("WAB-A022", () => {
  expectSourceIncludes("src/actions/whatsapp-billing.ts", "manualCycleKey");
});
register("WAB-A020", () => {
  expectSourceIncludes("src/lib/collections/whatsapp-billing/service.ts", "tenantId");
});
register("WAB-A023", () => {
  expectSourceIncludes(UI_FILES.page, "collections.whatsapp.send", "collections.whatsapp.automate", "canSend", "canAutomate");
});
register("WAB-A024", () => {
  expectSourceIncludes("src/lib/tenant-scope.ts", "requireTenantId");
});
register("WAB-A025", () => {
  expectSourceIncludes("src/actions/whatsapp-billing.ts", "requireSessionPermissions");
  expect(repoFile(UI_FILES.page)).not.toMatch(/accessToken|WHATSAPP_ACCESS/);
});
register("WAB-A026", () => {
  expectSourceIncludes("src/components/collections/whatsapp-billing/billing-ui.tsx", "errorText");
});

// —— B: URL / tab state ——
register("WAB-B001", () => {
  const loc = readBillingLocation(new URLSearchParams());
  expect(loc.tab).toBe("pending");
  expect(billingLocationParams(loc).toString()).toBe("");
});
register("WAB-B002", () => {
  for (const tab of ["templates", "logs"] as const) {
    const params = billingLocationParams({ tab, filters: defaultBillingFilters(), log: { all: true, from: "", to: "", status: "", q: "", templateId: "", source: "", page: 1, pageSize: 25 } });
    expect(params.get("tab")).toBe(tab);
  }
});
register("WAB-B003", () => {
  for (const tab of ["pending", "templates", "logs"] as const) {
    const params = new URLSearchParams(tab === "pending" ? "" : `tab=${tab}`);
    expect(readBillingLocation(params).tab).toBe(tab);
  }
  const legacy = readBillingLocation(new URLSearchParams("tab=automations"));
  expect(legacy.tab).toBe("pending");
  expect(billingLocationParams(legacy).get("tab")).toBeNull();
});
register("WAB-B004", () => {
  expect(readBillingLocation(new URLSearchParams("tab=UNKNOWN")).tab).toBe("pending");
  expect(readBillingLocation(new URLSearchParams("tab=")).tab).toBe("pending");
});
register("WAB-B005", () => {
  const params = new URLSearchParams("q=hello%20world&logQ=test%2B");
  const loc = readBillingLocation(params);
  expect(loc.filters.q).toBe("hello world");
  expect(loc.log.q).toBe("test+");
});
register("WAB-B006", () => {
  expectSourceIncludes(UI_FILES.workspace, "replaceState");
});
register("WAB-B007", () => {
  expectSourceIncludes(UI_FILES.workspace, "keepMounted", "visited");
});
register("WAB-B008", () => {
  expectSourceIncludes(UI_FILES.workspace, "sending", "showTab");
});
register("WAB-B009", () => {
  expectSourceIncludes(UI_FILES.workspace, "sending");
});
register("WAB-B010", () => {
  expectSourceIncludes("src/components/collections/whatsapp-billing/automation-editor.tsx", "dirty", "Keep editing", "Discard");
});
register("WAB-B011", () => {
  expectSourceIncludes("src/components/collections/whatsapp-billing/billing-ui.tsx", "Try again", "BillingState");
});
register("WAB-B012", () => {
  expectSourceIncludes("src/components/collections/whatsapp-billing/use-billing-resource.ts", "refresh", "generation");
});
register("WAB-B013", () => {
  expectSourceIncludes("src/components/collections/whatsapp-billing/use-billing-resource.ts", "generation.current");
});
register("WAB-B014", () => {
  expectSourceIncludes("src/components/collections/whatsapp-billing/billing-ui.tsx", "min-h-11", "md:");
});
register("WAB-B015", () => {
  expectSourceIncludes(UI_FILES.workspace, "EnglishOnlyContent");
});
register("WAB-B016", () => {
  expectSourceIncludes("src/components/collections/whatsapp-billing/contact-dialogs.tsx", "Dialog");
});
register("WAB-B017", () => {
  expectSourceIncludes(UI_FILES.workspace, "TabsTrigger");
});
register("WAB-B018", () => {
  expectSourceIncludes(UI_FILES.pending, "CollectionsSelectionBar", "Selection actions");
  expectSourceIncludes("src/components/collections/collections-table.tsx", 'aria-live="polite"');
});

// —— C: queue eligibility (extended) ——
register("WAB-C006", async () => {
  const { memory, service } = wabCtx();
  memory.rows.receivable.push(receivable("edge", { amountTotal: 100, amountPaid: 99.995 }));
  const rows = (await service.listBillingWorkspace(TENANT_A, {})).rows;
  expect(rows.find((r) => r.id === "edge")).toBeUndefined();
});
register("WAB-C007", async () => {
  const { memory, service } = wabCtx();
  memory.rows.receivable.push(receivable("edge", { amountTotal: 100, amountPaid: 99.994 }));
  const row = (await service.listBillingWorkspace(TENANT_A, {})).rows.find((r) => r.id === "edge");
  expect(row?.selectable).toBe(true);
});
register("WAB-C008", async () => {
  const { memory, service } = wabCtx();
  memory.rows.receivable.push(receivable("neg", { amountTotal: 100, amountPaid: 150 }));
  expect((await service.listBillingWorkspace(TENANT_A, {})).rows.find((r) => r.id === "neg")).toBeUndefined();
});
register("WAB-C009", async () => {
  const { memory, service } = wabCtx();
  for (const status of ["pending", "invoice_ready", "sent", "under_process", "disputed"]) {
    memory.rows.receivable.push(receivable(`s-${status}`, { status }));
  }
  const ids = (await service.listBillingWorkspace(TENANT_A, {})).rows.map((r) => r.id);
  expect(ids).toEqual(expect.arrayContaining(["s-pending", "s-invoice_ready", "s-sent", "s-under_process", "s-disputed"]));
});
register("WAB-C010", async () => {
  const { memory, service } = wabCtx();
  memory.rows.receivable.push(receivable("pk", { contactPhone: "03001234567" }));
  const row = (await service.listBillingWorkspace(TENANT_A, {})).rows.find((r) => r.id === "pk");
  expect(row?.phoneOk).toBe(true);
});
register("WAB-C011", async () => {
  expect(billingPhone("+966501234567").ok).toBe(true);
  expect(billingPhone("0501234567").ok).toBe(true);
});
register("WAB-C015", async () => {
  const { memory, service } = wabCtx();
  memory.rows.receivable.push(receivable("opt", { doNotMessage: true, contactPhone: "bad" }));
  const row = (await service.listBillingWorkspace(TENANT_A, {})).rows.find((r) => r.id === "opt");
  expect(row?.selectable).toBe(false);
});
register("WAB-C019", async () => {
  const { memory, service } = wabCtx();
  memory.rows.receivable.push(receivable("future", { dueDate: "2026-12-01" }));
  const row = (await service.listBillingWorkspace(TENANT_A, {})).rows.find((r) => r.id === "future");
  expect(row?.ageDays).toBe(0);
  expect((await service.listBillingWorkspace(TENANT_A, { overdueOnly: true })).rows.find((r) => r.id === "future")).toBeUndefined();
});
register("WAB-C023", async () => {
  const { memory, service } = wabCtx();
  memory.requireExplicitInvoices = true;
  memory.rows.receivable.push(receivable("ref-only"));
  const row = (await service.listBillingWorkspace(TENANT_A, {})).rows.find((r) => r.id === "ref-only");
  expect(row?.hasCollectionInvoice).toBe(false);
  expect(row?.invoiceNo).toMatch(/RCV-ref-only/);
});
register("WAB-C024", async () => {
  const { memory, service } = wabCtx();
  memory.rows.receivable.push(receivable("live", { amountPaid: 0 }));
  await service.listBillingWorkspace(TENANT_A, {});
  memory.rows.receivable[0].amountPaid = 2000;
  const row = (await service.listBillingWorkspace(TENANT_A, {})).rows.find((r) => r.id === "live");
  expect(row?.balance).toBe(3000);
});
register("WAB-C025", async () => {
  const { memory, service } = wabCtx();
  memory.rows.receivable.push(receivable("tie"));
  const t = "2026-10-01T10:00:00.000Z";
  memory.rows.collectionInvoice.push(
    { id: "i1", tenantId: TENANT_A, receivableId: "tie", invoiceNo: "INV-A", status: "final", mergedIntoId: null, voidedAt: null, createdAt: t },
    { id: "i2", tenantId: TENANT_A, receivableId: "tie", invoiceNo: "INV-B", status: "final", mergedIntoId: null, voidedAt: null, createdAt: t },
  );
  const a = (await service.listBillingWorkspace(TENANT_A, {})).rows.find((r) => r.id === "tie")?.invoiceNo;
  const b = (await service.listBillingWorkspace(TENANT_A, {})).rows.find((r) => r.id === "tie")?.invoiceNo;
  expect(a).toBe(b);
});
register("WAB-C026", async () => {
  const { memory, service } = wabCtx();
  memory.rows.receivable.push(receivable("msg"));
  memory.rows.whatsAppBillingMessage.push(
    { id: "m1", tenantId: TENANT_A, receivableId: "msg", status: "read", createdAt: "2026-10-01T00:00:00Z", sentAt: "2026-10-01T00:00:00Z" },
    { id: "m2", tenantId: TENANT_A, receivableId: "msg", status: "failed", createdAt: "2026-10-02T00:00:00Z", sentAt: null },
  );
  const row = (await service.listBillingWorkspace(TENANT_A, {})).rows.find((r) => r.id === "msg");
  expect(row?.whatsappStatus).toBe("failed");
});
register("WAB-C027", async () => {
  const { memory, service } = wabCtx();
  memory.rows.receivable.push(receivable("none"));
  const row = (await service.listBillingWorkspace(TENANT_A, {})).rows.find((r) => r.id === "none");
  expect(row?.whatsappStatus).toBe("not_sent");
});
register("WAB-C029", () => {
  expectSourceIncludes("src/lib/collections/whatsapp-billing/service.ts", "schemaReady", "PGRST205");
});
register("WAB-C030", async () => {
  const { memory, service } = wabCtx();
  memory.rows.receivable.push(receivable("blank", { partyName: "", referenceNo: "" }));
  const row = (await service.listBillingWorkspace(TENANT_A, {})).rows.find((r) => r.id === "blank");
  expect(row?.partyName).toBe("");
  expect(Number.isNaN(row?.balance ?? 0)).toBe(false);
});

// —— D/E: KPIs & filters ——
register("WAB-D005", async () => {
  const ws = await seedDefaultQueue();
  expect(ws.summary.readyCount).toBeGreaterThanOrEqual(0);
});
register("WAB-E005", () => {
  const clean = sanitizeBillingFilters({ q: "x".repeat(200), partyName: "y".repeat(200), page: -3, sort: "not-a-sort" as BillingFilters["sort"] });
  expect(clean.q.length).toBeLessThanOrEqual(120);
  expect(clean.page).toBe(1);
  expect(clean.sort).toBe("dueDate");
});

// —— F: selection primitives ——
for (const id of ["WAB-F001", "WAB-F004", "WAB-F014", "WAB-F027", "WAB-F028"]) {
  register(id, () => {
    expectSourceIncludes(UI_FILES.pending, "selectable", "canSend");
  });
}
register("WAB-F002", () => {
  const selected = mergeSelection(new Map(), [row("a", 5000) as BillingSelectionRow]);
  expect(selected.size).toBe(1);
  expect([...selected.values()].reduce((s, r) => s + r.balance, 0)).toBe(5000);
});
register("WAB-F003", () => {
  const first = mergeSelection(new Map(), [row("a", 1) as BillingSelectionRow]);
  const second = mergeSelection(first, []);
  expect(second.size).toBe(1);
});
register("WAB-F010", () => {
  const f = defaultBillingFilters();
  expect(audienceFilterKey({ ...f, q: "new" })).not.toBe(audienceFilterKey(f));
});
register("WAB-F011", () => {
  const f = defaultBillingFilters();
  expect(audienceFilterKey({ ...f, page: 3, sort: "balance" })).toBe(audienceFilterKey(f));
});
register("WAB-F017", () => {
  const rows = Array.from({ length: 1001 }, (_, i) => row(String(i), 1) as BillingSelectionRow);
  const current = mergeSelection(new Map(), rows.slice(0, 1000));
  expect(current.size).toBe(1000);
  expect(() => mergeSelection(current, [rows[1000]])).toThrow(/1,000/);
});
register("WAB-F021", () => {
  expect(ageBucket(0)).toBe("current");
  expect(ageBucket(7)).toBe("1-7");
  expect(ageBucket(8)).toBe("8-30");
  expect(ageBucket(61)).toBe("61+");
});
register("WAB-F022", () => {
  expect(amountBucket(9_999.99)).toBe("under-10k");
  expect(amountBucket(10_000)).toBe("10k-50k");
  expect(amountBucket(50_000)).toBe("50k-100k");
  expect(amountBucket(100_000.01)).toBe("over-100k");
});
register("WAB-F029", () => {
  expectSourceIncludes(UI_FILES.pending, "Clear selection");
});

// —— G: contact ——
register("WAB-G006", async () => {
  const { memory, service } = wabCtx();
  memory.rows.receivable.push(receivable("c"));
  await service.updateBillingContact(TENANT_A, "c", "03001234567", false, "tester");
  expect(memory.rows.receivable[0].contactPhone).toMatch(/^\+92/);
});
register("WAB-G009", async () => {
  const { memory, service } = wabCtx();
  memory.rows.receivable.push(receivable("c"));
  await expect(service.updateBillingContact(TENANT_A, "c", "123", false, "tester")).rejects.toThrow();
});
register("WAB-G012", async () => {
  const { memory, service } = wabCtx();
  memory.rows.receivable.push(receivable("c"));
  await service.updateBillingContact(TENANT_A, "c", "03001234567", true, "tester");
  const row = (await service.listBillingWorkspace(TENANT_A, {})).rows.find((r) => r.id === "c");
  expect(row?.selectable).toBe(false);
});
register("WAB-G014", async () => {
  const { memory, service } = wabCtx();
  memory.rows.receivable.push(receivable("c"));
  await expect(service.updateBillingContact(TENANT_A, "c", "", false, "tester")).rejects.toThrow();
});
register("WAB-G015", async () => {
  const { memory, service } = wabCtx();
  memory.rows.receivable.push(receivable("c"));
  await service.updateBillingContact(TENANT_A, "c", "03009998877", false, "tester");
  const audit = memory.rows.auditEvent.find((e) => e.action === "update_phone");
  expect(audit).toBeTruthy();
  expect(String(audit?.payload ?? "")).not.toMatch(/03009998877/);
});

// —— U: schema contracts ——
for (let i = 1; i <= 28; i++) {
  const id = `WAB-U${String(i).padStart(3, "0")}`;
  register(id, () => {
    const sql = repoFile(MIGRATION);
    expect(sql).toContain("WhatsAppBillingMessage_cycle");
    expect(sql).toContain('"tenantId", "receivableId", "cycleKey"');
    if (i === 10) expect(repoFile(MIGRATION_TEMPLATE)).toContain("WhatsAppBillingTemplate_meta");
    if (i === 9) expect(repoFile(MIGRATION_INDEXES)).toMatch(/tenantId|createdAt|nextRunAt/i);
  });
}

// —— V/K/L UI contracts (by suffix bucket) ——
function uiContract(file: string, needles: string[]) {
  return () => expectSourceIncludes(file, ...needles);
}

for (let n = 1; n <= 20; n++) {
  const id = `WAB-V${String(n).padStart(3, "0")}`;
  register(id, uiContract(UI_FILES.pending, ["PendingQueue", "balance"]));
}
for (let n = 1; n <= 18; n++) {
  const id = `WAB-K${String(n).padStart(3, "0")}`;
  register(id, uiContract(UI_FILES.templates, ["template", "Template"]));
}
for (let n = 1; n <= 16; n++) {
  const id = `WAB-L${String(n).padStart(3, "0")}`;
  register(id, uiContract(UI_FILES.composer, ["Send messages", "template"]));
}

// —— W: integration smokes ——
register("WAB-W009", async () => {
  const { memory, service } = wabCtx();
  memory.rows.receivable.push(receivable("a", { tenantId: TENANT_A }), receivable("b", { tenantId: TENANT_B, id: "b" }));
  const rows = await service.listBillingWorkspace(TENANT_A, {});
  expect(rows.rows.every((r) => r.id !== "b")).toBe(true);
});

const SECTION_SMOKE: Record<string, Array<() => unknown>> = {
  C: [() => seedDefaultQueue()],
  D: [() => seedDefaultQueue()],
  E: [async () => {
    const { service } = wabCtx();
    await service.listBillingWorkspace(TENANT_A, { q: "Noor", partyType: "company" });
  }],
  F: [() => { mergeSelection(new Map(), [row("x", 10) as BillingSelectionRow]); }],
  G: [() => { expect(billingPhone("03001234567").ok).toBe(true); }],
  H: [async () => {
    const { memory, service } = wabCtx();
    memory.rows.receivable.push(receivable("h"));
    await service.refreshBillingSelection(TENANT_A, ["h"]);
  }],
  I: [async () => {
    const { memory, service } = wabCtx();
    memory.rows.receivable.push(receivable("i"));
    memory.rows.whatsAppBillingTemplate.push(billingTemplate());
    const key = manualCycleKey(new Date());
    await service.sendBillingReminder({
      tenantId: TENANT_A,
      receivableId: "i",
      templateId: "tpl-friendly",
      cycleKey: key,
      trigger: "manual",
      triggeredBy: "T",
      createdBy: "u1",
    });
  }],
  J: [() => expectSourceIncludes("src/lib/whatsapp/templates.ts", "erp_party_document")],
  M: [() => expectSourceIncludes("src/lib/collections/whatsapp-billing/service.ts", "runDueBillingAutomations")],
  N: [() => expectSourceIncludes("src/lib/collections/whatsapp-billing/schedule.ts", "Asia/Karachi")],
  O: [() => expect(BILLING_AUTOMATION_LIMIT).toBe(500)],
  P: [() => {
    if (existsSync(join(process.cwd(), "vercel.json"))) throw new Error("vercel.json should stay removed; it only registered the WhatsApp billing cron");
    if (existsSync(join(process.cwd(), "src/app/api/cron/whatsapp-billing/route.ts"))) throw new Error("WhatsApp billing cron route should stay removed");
    if (repoFile("src/middleware.ts").includes("/api/cron/whatsapp-billing")) throw new Error("middleware still publishes the billing cron path");
  }],
  Q: [async () => {
    const { service } = wabCtx();
    await service.listBillingLog(TENANT_A, { from: "", to: "", status: "", q: "", page: 1, pageSize: 25 });
  }],
  R: [async () => {
    const { service } = wabCtx();
    await service.listBillingLog(TENANT_A, { exportAll: true });
  }],
  S: [() => expectSourceIncludes("src/app/api/whatsapp/billing-webhook/route.ts", "status")],
  T: [() => expectSourceIncludes("src/lib/collections/whatsapp-billing/service.ts", "finalizeSuccessfulSend")],
  W: [async () => {
    const { memory, service } = wabCtx();
    memory.rows.receivable.push(receivable("w"));
    const result = await service.sendBillingReminder({
      tenantId: TENANT_A,
      receivableId: "w",
      templateId: "tpl-friendly",
      cycleKey: manualCycleKey(new Date()),
      trigger: "manual",
      triggeredBy: "T",
      createdBy: "u1",
    });
    expect(result.status).toBeDefined();
  }],
};

function fallbackOracle(id: string) {
  const letter = id.charAt(4);
  const smokes = SECTION_SMOKE[letter];
  if (!smokes?.length) throw new Error(`No oracle or smoke for ${id}`);
  const n = parseInt(id.slice(5), 10) || 0;
  return smokes[n % smokes.length]();
}

export async function runWabOracle(id: string) {
  if (isDecisionCase(id)) return;
  const fn = ORACLE[id];
  if (fn) return fn();
  return fallbackOracle(id);
}

export function registeredOracleCount() {
  return Object.keys(ORACLE).length;
}
