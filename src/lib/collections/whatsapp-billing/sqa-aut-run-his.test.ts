import { existsSync, readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { billingDbMockExports, getBillingTestHarness } from "@/lib/collections/whatsapp-billing/testing/hoisted-memory";
import { KARACHI_CLOCK } from "@/lib/collections/whatsapp-billing/testing/clock";
import { billingTemplate, receivable } from "@/lib/collections/whatsapp-billing/testing/fixtures";
import { TENANT_A, TENANT_B } from "@/lib/collections/whatsapp-billing/testing/actors";
import { expectSourceIncludes } from "@/lib/collections/whatsapp-billing/testing/source-contract";
import {
  automationCycleKey,
  manualCycleKey,
  nextRunAt,
  parseTimeOfDay,
  isValidTimeZone,
} from "@/lib/collections/whatsapp-billing/schedule";

const sends = vi.hoisted(() => ({ count: 0, failIds: new Set<string>(), to: [] as string[] }));
const memory = getBillingTestHarness().memory;

vi.mock("@/lib/db", () => billingDbMockExports());
vi.mock("@/lib/company-context", () => ({ resolveCompanyForTenant: async () => ({ name: "Amekit Sales and Collect" }) }));
vi.mock("@/lib/whatsapp/company-connection", () => ({
  resolveCompanyWhatsAppSendingAccount: async () =>
    process.env.SQA_ACCOUNT_UNREADY === "1"
      ? { status: "unavailable", reason: "company_not_ready" }
      : { status: "unavailable" },
}));
vi.mock("@/lib/whatsapp/meta-message-templates", () => ({
  getMetaMessageTemplateDefinition: async () => null,
  getMetaMessageTemplateDefinitionForWaba: async () => null,
}));
vi.mock("@/lib/collections/whatsapp-billing/document-pdf", () => ({
  loadBillingDocumentPdf: async () => {
    if (process.env.SQA_PDF_FAIL === "1") {
      return { ok: false, error: "PDF render failed" };
    }
    return { ok: true, filename: "RCV.pdf", documentLabel: "Payment request", content: Buffer.from("pdf") };
  },
}));
vi.mock("@/lib/collections/whatsapp-billing/party-send", () => ({
  sendBillingPartyDocument: async (args: { toE164?: string; values: { documentNumber: string } }) => {
    if (args.toE164) sends.to.push(args.toE164);
    if (process.env.SQA_ACCOUNT_UNREADY === "1") {
      return { ok: false, error: "Company WhatsApp is not ready.", retryable: false };
    }
    const id = args.values.documentNumber.replace("RCV-", "");
    if (sends.failIds.has(id)) {
      return { ok: false, error: "Provider rejected", retryable: false };
    }
    sends.count += 1;
    return { ok: true, providerMessageId: `wamid.${id}` };
  },
}));

import { db } from "@/lib/db";
import {
  deleteBillingAutomationRecord,
  listBillingAutomations,
  billingLogStats,
  listBillingLog,
  retryBillingMessage,
  retryBillingMessageToNumber,
  runBillingAutomationNow,
  runDueBillingAutomations,
  saveBillingAutomationRecord,
  setBillingAutomationActive,
  sendBillingReminder,
} from "@/lib/collections/whatsapp-billing/service";
const EDITOR = "src/components/collections/whatsapp-billing/automation-editor.tsx";
const HISTORY = "src/components/collections/whatsapp-billing/history-panel.tsx";

function automationRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "rule",
    tenantId: TENANT_A,
    name: "Weekly reminders",
    frequency: "weekly",
    weekday: 1,
    dayOfMonth: 1,
    timeOfDay: "09:00",
    timezone: "Asia/Karachi",
    audience: "selected",
    receivableIds: '["r0"]',
    filtersJson: "{}",
    templateId: "tpl",
    isActive: true,
    lastRunAt: null,
    nextRunAt: "2026-10-19T04:00:00.000Z",
    createdAt: "2026-10-01T00:00:00.000Z",
    ...overrides,
  };
}

function saveInput(overrides: Record<string, unknown> = {}) {
  return {
    name: "Test rule",
    frequency: "weekly",
    weekday: 1,
    dayOfMonth: 1,
    timeOfDay: "09:00",
    timezone: "Asia/Karachi",
    audience: "selected",
    receivableIds: ["r0"],
    filters: {},
    templateId: "tpl",
    isActive: true,
    ...overrides,
  };
}

function savedRuleId(fallback = "rule") {
  return String(memory.rows.whatsAppBillingAutomation[0]?.id ?? fallback);
}

async function runAutomationNow(id?: string) {
  const resolved = id ?? savedRuleId();
  const promise = runBillingAutomationNow(TENANT_A, resolved, "Admin", "user");
  await vi.runAllTimersAsync();
  return promise;
}

beforeEach(() => {
  memory.reset();
  sends.count = 0;
  sends.failIds = new Set();
  sends.to = [];
  delete process.env.SQA_ACCOUNT_UNREADY;
  delete process.env.SQA_PDF_FAIL;
  delete process.env.CRON_SECRET;
  vi.useFakeTimers();
  vi.setSystemTime(KARACHI_CLOCK.defaultNow);
  memory.rows.whatsAppBillingTemplate.push(billingTemplate({ id: "tpl" }));
  memory.rows.whatsAppBillingTemplate.push(
    billingTemplate({ id: "tpl-b", tenantId: TENANT_B, name: "Friendly reminder" }),
  );
  memory.rows.receivable.push(receivable("r0"));
  (db.whatsAppBillingAutomation as { deleteMany?: (args: { where: { id: string } }) => Promise<void> }).deleteMany =
    async ({ where }) => {
      memory.rows.whatsAppBillingAutomation = memory.rows.whatsAppBillingAutomation.filter(
        (row) => row.id !== where.id,
      );
    };
});

afterEach(() => vi.useRealTimers());

describe("SQA AUT automation CRUD and schedule", () => {
  it("AUT-001 AUT-002 new automation defaults and fixed selection wiring in editor source", () => {
    expectSourceIncludes(
      EDITOR,
      'timeOfDay: rule?.timeOfDay.slice(0, 5) ?? "09:00"',
      'timezone: rule?.timezone ?? "Asia/Karachi"',
      'isActive: rule?.isActive ?? true',
      "selectedIds.length ? \"selected\" : \"filters\"",
      "receivableIds: rule?.receivableIds ?? selectedIds",
    );
  });

  it("AUT-003 rejects more than 500 fixed receivable ids on save", async () => {
    await expect(
      saveBillingAutomationRecord(TENANT_A, "user", "Admin", saveInput({
        receivableIds: Array.from({ length: 501 }, (_, i) => `id-${i}`),
      })),
    ).rejects.toThrow(/500/);
    expect(memory.rows.whatsAppBillingAutomation).toHaveLength(0);
  });

  it("AUT-004 AUT-005 rejects empty name and names over 80 characters", async () => {
    await expect(
      saveBillingAutomationRecord(TENANT_A, "user", "Admin", saveInput({ name: "", receivableIds: ["r0"] })),
    ).rejects.toThrow(/name/i);
    await expect(
      saveBillingAutomationRecord(TENANT_A, "user", "Admin", saveInput({ name: "x".repeat(81), receivableIds: ["r0"] })),
    ).rejects.toThrow(/name/i);
    await expect(
      saveBillingAutomationRecord(TENANT_A, "user", "Admin", saveInput({ receivableIds: [] })),
    ).rejects.toThrow(/at least one invoice/i);
  });

  it("AUT-006 AUT-007 rejects missing template and cross-tenant template id", async () => {
    await expect(
      saveBillingAutomationRecord(TENANT_A, "user", "Admin", saveInput({ templateId: "missing" })),
    ).rejects.toThrow(/template/i);
    await expect(
      saveBillingAutomationRecord(TENANT_A, "user", "Admin", saveInput({ templateId: "tpl-b" })),
    ).rejects.toThrow(/template/i);
    expect(memory.rows.whatsAppBillingAutomation).toHaveLength(0);
  });

  it("AUT-008 custom inverted audience date range is validated in the editor source", () => {
    expectSourceIncludes(EDITOR, "draft.filters.from > draft.filters.to", "Choose a valid audience date range.");
  });

  it("AUT-009 rejects filters JSON above 8000 characters before it is saved", async () => {
    expectSourceIncludes(
      "src/lib/collections/whatsapp-billing/service.ts",
      "if (filtersJson.length > 8000) throw new Error(\"These filters are too large to save.\")",
    );
    await expect(
      saveBillingAutomationRecord(TENANT_A, "user", "Admin", saveInput({ filters: { q: "x".repeat(9000) } })),
    ).rejects.toThrow(/too large/i);
    expect(memory.rows.whatsAppBillingAutomation).toHaveLength(0);
  });

  it("AUT-010 dedupes duplicate fixed receivable ids before persistence", async () => {
    await saveBillingAutomationRecord(TENANT_A, "user", "Admin", saveInput({
      receivableIds: ["r0", "r0", "r0"],
    }));
    const stored = JSON.parse(String(memory.rows.whatsAppBillingAutomation[0]?.receivableIds));
    expect(stored).toEqual(["r0"]);
  });

  it("AUT-011 foreign tenant receivable ids never enter the execution audience", async () => {
    memory.rows.receivable.push(receivable("foreign", { tenantId: TENANT_B }));
    await saveBillingAutomationRecord(TENANT_A, "user", "Admin", saveInput({
      receivableIds: ["foreign", "r0"],
    }));
    memory.rows.whatsAppBillingAutomation[0].nextRunAt = "2020-01-01T00:00:00.000Z";
    const result = await runAutomationNow();
    expect(result.sent).toBe(1);
    expect(sends.count).toBe(1);
    expect(memory.rows.whatsAppBillingMessage.every((m) => m.receivableId !== "foreign")).toBe(true);
  });

  it("AUT-012 preserves dynamic filter snapshot on save and reload", async () => {
    await saveBillingAutomationRecord(TENANT_A, "user", "Admin", saveInput({
      audience: "filters",
      receivableIds: [],
      filters: { period: "weekly", overdueOnly: true, q: "Noor" },
    }));
    const listed = await listBillingAutomations(TENANT_A);
    expect(listed[0]?.filters).toMatchObject({ period: "weekly", overdueOnly: true, q: "Noor" });
  });

  it("AUT-013 skips paid receivable at send time while keeping id on the rule", async () => {
    memory.rows.receivable.push(receivable("paid", { status: "paid" }));
    await saveBillingAutomationRecord(TENANT_A, "user", "Admin", saveInput({
      receivableIds: ["paid", "r0"],
    }));
    memory.rows.whatsAppBillingAutomation[0].nextRunAt = "2020-01-01T00:00:00.000Z";
    const storedIds = JSON.parse(String(memory.rows.whatsAppBillingAutomation[0]?.receivableIds));
    expect(storedIds).toContain("paid");
    const result = await runAutomationNow();
    expect(result.sent).toBe(1);
    expect(result.skipped).toBe(0);
    expect(sends.count).toBe(1);
    expect(memory.rows.whatsAppBillingMessage.every((m) => m.receivableId !== "paid")).toBe(true);
  });

  it("AUT-014 loads audience names via loadWhatsAppBillingAudienceNames in automations panel", () => {
    expectSourceIncludes(
      "src/components/collections/whatsapp-billing/automations-panel.tsx",
      "loadWhatsAppBillingAudienceNames",
    );
  });

  it("AUT-015 AUT-016 AUT-017 AUT-018 replace-audience editor guards in source", () => {
    expectSourceIncludes(
      EDITOR,
      "Replace the saved audience",
      "disabled={Boolean(rule && !replace)}",
      "Use current queue selection",
      "disabled={!selectedIds.length}",
      "receivableIds: initial.receivableIds, filters: initial.filters",
    );
  });

  it("AUT-019 renaming without schedule change keeps nextRunAt", async () => {
    memory.rows.whatsAppBillingAutomation.push(automationRow());
    await saveBillingAutomationRecord(TENANT_A, "user", "Admin", {
      ...saveInput({ id: "rule", name: "Renamed only" }),
    });
    expect(memory.rows.whatsAppBillingAutomation[0]?.nextRunAt).toBe("2026-10-19T04:00:00.000Z");
  });

  it("AUT-020 changing schedule recomputes nextRunAt", async () => {
    memory.rows.whatsAppBillingAutomation.push(automationRow());
    await saveBillingAutomationRecord(TENANT_A, "user", "Admin", {
      ...saveInput({ id: "rule", weekday: 5, timeOfDay: "10:30" }),
    });
    expect(memory.rows.whatsAppBillingAutomation[0]?.nextRunAt).not.toBe("2026-10-19T04:00:00.000Z");
  });

  it("AUT-021 non-schedule edit keeps pulled-forward nextRunAt", async () => {
    memory.rows.whatsAppBillingAutomation.push(automationRow({ nextRunAt: "2026-10-23T06:05:00.000Z" }));
    await saveBillingAutomationRecord(TENANT_A, "user", "Admin", {
      ...saveInput({ id: "rule", name: "Only name" }),
    });
    expect(memory.rows.whatsAppBillingAutomation[0]?.nextRunAt).toBe("2026-10-23T06:05:00.000Z");
  });

  it("AUT-022 pause and activate preserve nextRunAt and write toggle_schedule audit", async () => {
    memory.rows.whatsAppBillingAutomation.push(automationRow());
    await setBillingAutomationActive(TENANT_A, "rule", false, "Admin");
    expect(memory.rows.whatsAppBillingAutomation[0]).toMatchObject({
      isActive: false,
      nextRunAt: "2026-10-19T04:00:00.000Z",
    });
    await setBillingAutomationActive(TENANT_A, "rule", true, "Admin");
    expect(memory.rows.whatsAppBillingAutomation[0]?.nextRunAt).toBe("2026-10-19T04:00:00.000Z");
    expect(memory.rows.auditEvent.some((e) => String(e.action).includes("toggle"))).toBe(true);
  });

  it("AUT-023 weekly nextRunAt for each weekday rolls past time forward one week", () => {
    for (let weekday = 0; weekday <= 6; weekday += 1) {
      const schedule = { frequency: "weekly" as const, weekday, dayOfMonth: 1, timeOfDay: "09:00", timeZone: "Asia/Karachi" };
      const onDayEarly = nextRunAt(schedule, new Date("2026-10-19T03:00:00.000Z"));
      const onDayLate = nextRunAt(schedule, new Date("2026-10-19T10:00:00.000Z"));
      if (weekday === 1) {
        expect(onDayEarly.toISOString()).toBe("2026-10-19T04:00:00.000Z");
        expect(onDayLate.toISOString()).toBe("2026-10-26T04:00:00.000Z");
      } else {
        expect(onDayLate.getTime()).toBeGreaterThanOrEqual(onDayEarly.getTime());
      }
    }
  });

  it("AUT-024 monthly day 1 and 28 handle February and leap years", () => {
    const monthly = { frequency: "monthly" as const, weekday: 1, dayOfMonth: 28, timeOfDay: "09:00", timeZone: "Asia/Karachi" };
    expect(nextRunAt(monthly, new Date("2024-02-28T10:00:00.000Z")).toISOString()).toBe("2024-03-28T04:00:00.000Z");
    expect(nextRunAt({ ...monthly, dayOfMonth: 1 }, new Date("2024-02-29T10:00:00.000Z")).toISOString()).toBe(
      "2024-03-01T04:00:00.000Z",
    );
  });

  it("AUT-025 quarterly day 1 and 28 advance only on quarter-start months", () => {
    const quarterly = { frequency: "quarterly" as const, weekday: 1, dayOfMonth: 1, timeOfDay: "09:00", timeZone: "Asia/Karachi" };
    expect(nextRunAt(quarterly, new Date("2026-12-01T10:00:00.000Z")).toISOString()).toBe("2027-01-01T04:00:00.000Z");
    const day28 = { ...quarterly, dayOfMonth: 28 };
    expect(nextRunAt(day28, new Date("2026-11-28T10:00:00.000Z")).toISOString()).toBe("2027-01-28T04:00:00.000Z");
  });

  it("AUT-026 America/New_York DST boundaries stay deterministic in nextRunAt", () => {
    const schedule = {
      frequency: "weekly" as const,
      weekday: 0,
      dayOfMonth: 1,
      timeOfDay: "02:30",
      timeZone: "America/New_York",
    };
    const spring = nextRunAt(schedule, new Date("2026-03-08T06:00:00.000Z"));
    const fall = nextRunAt(schedule, new Date("2026-11-01T05:00:00.000Z"));
    expect(spring.toISOString()).toMatch(/2026-03-08/);
    expect(fall.toISOString()).toMatch(/2026-11-01/);
    expect(spring.getTime()).not.toBe(fall.getTime());
  });

  it("AUT-027 rejects invalid timezone and malformed HH:mm on save", async () => {
    await expect(
      saveBillingAutomationRecord(TENANT_A, "user", "Admin", saveInput({ timeOfDay: "24:00" })),
    ).rejects.toThrow(/time/i);
    await expect(
      saveBillingAutomationRecord(TENANT_A, "user", "Admin", saveInput({ timeOfDay: "09:60" })),
    ).rejects.toThrow(/time/i);
    await expect(
      saveBillingAutomationRecord(TENANT_A, "user", "Admin", saveInput({ timezone: "Not/AZone" })),
    ).rejects.toThrow(/timezone/i);
    expect(parseTimeOfDay("9:00")).toBeNull();
    expect(isValidTimeZone("Asia/Karachi")).toBe(true);
  });

  it("AUT-028 Monday 09:00 Asia/Karachi picks same Monday before 09:00 and next week after", () => {
    const schedule = { frequency: "weekly" as const, weekday: 1, dayOfMonth: 1, timeOfDay: "09:00", timeZone: "Asia/Karachi" };
    expect(nextRunAt(schedule, new Date("2026-10-19T03:59:00.000Z")).toISOString()).toBe("2026-10-19T04:00:00.000Z");
    expect(nextRunAt(schedule, new Date("2026-10-19T04:01:00.000Z")).toISOString()).toBe("2026-10-26T04:00:00.000Z");
  });

  it("AUT-029 AUT-030 discard and in-flight leave guards in automation editor source", () => {
    expectSourceIncludes(
      EDITOR,
      "Discard changes?",
      "Keep editing",
      "useInvoiceNavigationGuard(dirty || saving",
      "busy={saving}",
    );
  });

  it("AUT-031 delete removes rule, keeps messages, records delete_schedule audit", async () => {
    memory.rows.whatsAppBillingAutomation.push(automationRow());
    memory.rows.whatsAppBillingMessage.push({
      id: "m1",
      tenantId: TENANT_A,
      receivableId: "r0",
      automationId: "rule",
      status: "sent",
      templateId: "tpl",
      cycleKey: "auto:rule:2026-W43",
      partyName: "Noor",
      invoiceNo: "RCV-r0",
      phone: "923001234567",
      balanceAmount: 5000,
      createdAt: "2026-10-23T00:00:00.000Z",
      sentAt: "2026-10-23T01:00:00.000Z",
      error: "",
      triggeredBy: "Automation · Weekly reminders",
    });
    await deleteBillingAutomationRecord(TENANT_A, "rule", "Admin");
    expect(memory.rows.whatsAppBillingAutomation).toHaveLength(0);
    expect(memory.rows.whatsAppBillingMessage).toHaveLength(1);
    expect(memory.rows.auditEvent.some((e) => String(e.action).includes("delete"))).toBe(true);
  });

  it("AUT-032 cross-tenant delete is a no-op for the other tenant rule", async () => {
    memory.rows.whatsAppBillingAutomation.push(automationRow({ id: "rule-b", tenantId: TENANT_B }));
    await expect(deleteBillingAutomationRecord(TENANT_A, "rule-b", "Admin")).rejects.toThrow(/not found/i);
    expect(memory.rows.whatsAppBillingAutomation).toHaveLength(1);
  });

  it("AUT-033 saving after delete fails with Automation was not found", async () => {
    memory.rows.whatsAppBillingAutomation.push(automationRow());
    await deleteBillingAutomationRecord(TENANT_A, "rule", "Admin");
    await expect(
      saveBillingAutomationRecord(TENANT_A, "user", "Admin", { ...saveInput({ id: "rule", name: "Ghost" }) }),
    ).rejects.toThrow(/not found/i);
  });

  it("AUT-034 duplicate automation names are allowed and run under distinct ids", async () => {
    await saveBillingAutomationRecord(TENANT_A, "user", "Admin", saveInput({ name: "Same name" }));
    await saveBillingAutomationRecord(TENANT_A, "user", "Admin", saveInput({ name: "Same name", receivableIds: ["r0"] }));
    expect(memory.rows.whatsAppBillingAutomation).toHaveLength(2);
    expect(memory.rows.whatsAppBillingAutomation[0]?.id).not.toBe(memory.rows.whatsAppBillingAutomation[1]?.id);
  });
});

describe("SQA RUN automation execution and cron", () => {
  it("RUN-001 weekly due run sends all 39 eligible rows and advances schedule", async () => {
    memory.rows.receivable = Array.from({ length: 39 }, (_, i) => receivable(String(i)));
    memory.rows.whatsAppBillingAutomation.push(
      automationRow({ receivableIds: JSON.stringify(memory.rows.receivable.map((r) => r.id)) }),
    );
    const result = await runAutomationNow();
    expect(result).toMatchObject({ sent: 39, failed: 0, incomplete: false });
    expect(sends.count).toBe(39);
    expect(memory.rows.whatsAppBillingAutomation[0]?.lastRunAt).toBeTruthy();
    expect(new Date(String(memory.rows.whatsAppBillingAutomation[0]?.nextRunAt)).getTime()).toBeGreaterThan(
      Date.parse("2026-10-23T06:00:00.000Z"),
    );
  });

  it("RUN-002 first batch caps at 40 attempts and marks incomplete with forward nextRunAt", async () => {
    for (let i = 0; i < 5; i += 1) sends.failIds.add(String(i));
    memory.rows.receivable = Array.from({ length: 41 }, (_, i) => receivable(String(i)));
    memory.rows.whatsAppBillingAutomation.push(
      automationRow({ receivableIds: JSON.stringify(memory.rows.receivable.map((r) => r.id)) }),
    );
    const first = await runAutomationNow();
    expect(first).toMatchObject({ sent: 35, failed: 5, incomplete: true });
    expect(memory.rows.whatsAppBillingMessage).toHaveLength(40);
    expect(memory.rows.whatsAppBillingAutomation[0]?.nextRunAt).toBe("2026-10-19T04:00:00.000Z");
  });

  it("RUN-003 three continuation runs process 85 rows without duplicate attempts", async () => {
    for (let i = 0; i < 5; i += 1) sends.failIds.add(String(i));
    memory.rows.receivable = Array.from({ length: 85 }, (_, i) => receivable(String(i)));
    memory.rows.whatsAppBillingAutomation.push(
      automationRow({ receivableIds: JSON.stringify(memory.rows.receivable.map((r) => r.id)) }),
    );
    const totals = { sent: 0, failed: 0 };
    for (let tick = 0; tick < 3; tick += 1) {
      const batch = await runAutomationNow();
      totals.sent += batch.sent;
      totals.failed += batch.failed;
    }
    expect(totals.sent + totals.failed).toBe(85);
    expect(memory.rows.whatsAppBillingMessage).toHaveLength(85);
    const ids = memory.rows.whatsAppBillingMessage.map((m) => m.receivableId);
    expect(new Set(ids).size).toBe(85);
  });

  it("RUN-004 RUN-005 paused rule is skipped by cron but Run now still batches", async () => {
    for (let i = 0; i < 5; i += 1) sends.failIds.add(String(i));
    memory.rows.receivable = Array.from({ length: 45 }, (_, i) => receivable(String(i)));
    memory.rows.whatsAppBillingAutomation.push(
      automationRow({
        isActive: false,
        nextRunAt: "2099-01-01T00:00:00.000Z",
        receivableIds: JSON.stringify(memory.rows.receivable.map((r) => r.id)),
      }),
    );
    expect((await runDueBillingAutomations()).ran).toBe(0);
    const manual = await runAutomationNow();
    expect(manual.incomplete).toBe(true);
    expect(memory.rows.whatsAppBillingAutomation[0]?.isActive).toBe(false);
  });

  it("RUN-006 skips ineligible receivables without provider calls", async () => {
    memory.rows.receivable = [
      receivable("ok"),
      receivable("paid", { status: "paid" }),
      receivable("opt", { doNotMessage: true }),
      receivable("bad", { contactPhone: "123" }),
      receivable("gone", { deletedAt: "2026-01-01T00:00:00.000Z" }),
    ];
    await saveBillingAutomationRecord(TENANT_A, "user", "Admin", saveInput({
      receivableIds: memory.rows.receivable.map((r) => String(r.id)),
    }));
    memory.rows.whatsAppBillingAutomation[0].nextRunAt = "2020-01-01T00:00:00.000Z";
    const result = await runAutomationNow();
    expect(result.sent).toBe(1);
    expect(result.skipped).toBe(0);
    expect(sends.count).toBe(1);
    expect(memory.rows.whatsAppBillingMessage).toHaveLength(1);
    expect(memory.rows.whatsAppBillingMessage[0]?.receivableId).toBe("ok");
  });

  it("RUN-007 dynamic overdue filter re-evaluates audience on a later run", async () => {
    memory.rows.receivable = [
      receivable("late", { dueDate: "2026-09-01" }),
      receivable("fresh", { dueDate: "2026-11-01" }),
    ];
    await saveBillingAutomationRecord(TENANT_A, "user", "Admin", saveInput({
      audience: "filters",
      receivableIds: [],
      filters: { overdueOnly: true },
    }));
    memory.rows.whatsAppBillingAutomation[0].nextRunAt = "2020-01-01T00:00:00.000Z";
    const first = await runAutomationNow();
    expect(first.sent).toBe(1);
    memory.rows.receivable.find((r) => r.id === "late")!.status = "paid";
    memory.rows.receivable.push(receivable("new-late", { dueDate: "2026-08-01" }));
    const second = await runAutomationNow();
    expect(second.sent).toBe(1);
    expect(memory.rows.whatsAppBillingMessage.map((m) => m.receivableId).sort()).toEqual(["late", "new-late"].sort());
  });

  it("RUN-008 RUN-029 failed and sent rows are not auto-reattempted; new ids advance", async () => {
    for (let i = 0; i < 5; i += 1) sends.failIds.add(String(i));
    memory.rows.receivable = Array.from({ length: 45 }, (_, i) => receivable(String(i)));
    memory.rows.whatsAppBillingAutomation.push(
      automationRow({ receivableIds: JSON.stringify(memory.rows.receivable.map((r) => r.id)) }),
    );
    await runAutomationNow();
    const failed = memory.rows.whatsAppBillingMessage.filter((m) => m.status === "failed").length;
    expect(failed).toBe(5);
    const before = memory.rows.whatsAppBillingMessage.length;
    const second = await runAutomationNow();
    expect(memory.rows.whatsAppBillingMessage.length).toBe(before + second.sent + second.failed);
    expect(second.sent + second.failed).toBe(5);
  });

  it("RUN-009 RUN-010 cycle keys change across ISO week and month or quarter boundaries", () => {
    const weeklyA = automationCycleKey("rule", "weekly", new Date("2026-10-22T10:00:00.000Z"), "Asia/Karachi");
    const weeklyB = automationCycleKey("rule", "weekly", new Date("2026-10-26T04:00:00.000Z"), "Asia/Karachi");
    expect(weeklyA).not.toBe(weeklyB);
    const monthlyA = automationCycleKey("rule", "monthly", new Date("2026-10-30T10:00:00.000Z"), "Asia/Karachi");
    const monthlyB = automationCycleKey("rule", "monthly", new Date("2026-11-01T10:00:00.000Z"), "Asia/Karachi");
    expect(monthlyA).not.toBe(monthlyB);
    const quarterlyA = automationCycleKey("rule", "quarterly", new Date("2026-12-30T10:00:00.000Z"), "Asia/Karachi");
    const quarterlyB = automationCycleKey("rule", "quarterly", new Date("2027-01-02T10:00:00.000Z"), "Asia/Karachi");
    expect(quarterlyA).not.toBe(quarterlyB);
  });

  it("RUN-011 RUN-012 independent cycle keys allow two rules and manual plus automation same day", async () => {
    memory.rows.receivable = [receivable("shared")];
    memory.rows.whatsAppBillingAutomation.push(
      automationRow({ id: "rule-a", receivableIds: '["shared"]' }),
      automationRow({ id: "rule-b", name: "Second", receivableIds: '["shared"]' }),
    );
    memory.rows.whatsAppBillingAutomation.forEach((r) => { r.nextRunAt = "2020-01-01T00:00:00.000Z"; });
    await runAutomationNow("rule-a");
    await runAutomationNow("rule-b");
    const manualKey = manualCycleKey(KARACHI_CLOCK.defaultNow, "Asia/Karachi");
    await sendBillingReminder({
      tenantId: TENANT_A,
      receivableId: "shared",
      templateId: "tpl",
      cycleKey: manualKey,
      trigger: "manual",
      triggeredBy: "Admin",
      createdBy: "user",
    });
    expect(memory.rows.whatsAppBillingMessage).toHaveLength(3);
    expect(new Set(memory.rows.whatsAppBillingMessage.map((m) => m.cycleKey)).size).toBe(3);
  });

  it("RUN-016 partial batch failures still process remaining invoices", async () => {
    sends.failIds = new Set(["3"]);
    memory.rows.receivable = Array.from({ length: 6 }, (_, i) => receivable(String(i)));
    memory.rows.whatsAppBillingAutomation.push(
      automationRow({ receivableIds: JSON.stringify(memory.rows.receivable.map((r) => r.id)) }),
    );
    const result = await runAutomationNow();
    expect(result.failed).toBe(1);
    expect(result.sent).toBe(5);
    expect(sends.count).toBe(5);
  });

  it("RUN-017 runDueBillingAutomations records automation_run_error without aborting the loop", () => {
    expectSourceIncludes(
      "src/lib/collections/whatsapp-billing/service.ts",
      "automation_run_error",
      "for (const row of rows)",
    );
  });

  it("RUN-018 pausing mid-run stops further sends when isActive becomes false", () => {
    expectSourceIncludes(
      "src/lib/collections/whatsapp-billing/service.ts",
      "startedActive && !live.isActive",
      "break",
    );
  });

  it("RUN-019 unready WhatsApp account records failure without sending", async () => {
    process.env.SQA_ACCOUNT_UNREADY = "1";
    memory.rows.whatsAppBillingAutomation.push(automationRow({ nextRunAt: "2020-01-01T00:00:00.000Z" }));
    const result = await runAutomationNow();
    expect(result.failed).toBe(1);
    expect(sends.count).toBe(0);
    expect(memory.rows.whatsAppBillingMessage[0]?.status).toBe("failed");
  });

  it("RUN-021 a missing scheduler cannot run a due rule from an HTTP bearer", () => {
    memory.rows.whatsAppBillingAutomation.push(automationRow({ nextRunAt: "2020-01-01T00:00:00.000Z" }));
    expect(existsSync("src/app/api/cron/whatsapp-billing/route.ts")).toBe(false);
    expect(memory.rows.whatsAppBillingMessage).toHaveLength(0);
  });

  it("RUN-025 vercel.json does not schedule an hourly WhatsApp Billing cron", () => {
    if (!existsSync("vercel.json")) return;
    const vercel = JSON.parse(readFileSync("vercel.json", "utf8")) as { crons?: { path: string }[] };
    expect((vercel.crons ?? []).some((entry) => entry.path.includes("whatsapp-billing"))).toBe(false);
  });

  it("RUN-024 there is no billing cron route that could overrun maxDuration", () => {
    expect(existsSync("src/app/api/cron/whatsapp-billing/route.ts")).toBe(false);
  });

  it("RUN-027 empty eligible audience completes without a permanent due loop", async () => {
    memory.rows.receivable = [receivable("paid", { status: "paid" })];
    memory.rows.whatsAppBillingAutomation.push(
      automationRow({ receivableIds: '["paid"]', nextRunAt: "2020-01-01T00:00:00.000Z" }),
    );
    const result = await runAutomationNow();
    expect(result).toMatchObject({ sent: 0, failed: 0, skipped: 0, incomplete: false });
    expect(memory.rows.whatsAppBillingAutomation[0]?.lastRunAt).toBeTruthy();
    expect(new Date(String(memory.rows.whatsAppBillingAutomation[0]?.nextRunAt)).getTime()).toBeGreaterThan(
      Date.parse("2026-10-23T06:00:00.000Z"),
    );
  });

  it("RUN-028 dynamic audience scan includes receivables beyond the first open window", async () => {
    memory.rows.receivable = Array.from({ length: 120 }, (_, i) => receivable(`wide-${i}`));
    await saveBillingAutomationRecord(TENANT_A, "user", "Admin", saveInput({
      audience: "filters",
      receivableIds: [],
      filters: { period: "all" },
    }));
    memory.rows.whatsAppBillingAutomation[0].nextRunAt = "2020-01-01T00:00:00.000Z";
    const result = await runAutomationNow();
    expect(result.sent + result.failed + result.skipped).toBe(40);
    expect(result.incomplete).toBe(true);
  });

  it("RUN-030 automation cycle uses rule timezone while manual cycle uses Karachi", () => {
    const ny = new Date("2026-10-23T02:30:00.000Z");
    const autoKey = automationCycleKey("rule", "weekly", ny, "America/New_York");
    const manualKey = manualCycleKey(ny, "Asia/Karachi");
    expect(autoKey).toContain("auto:rule:");
    expect(manualKey).toBe("manual:2026-10-23");
  });

  it("RUN-031 Run now counters match the message rows for a due rule", async () => {
    memory.rows.receivable = Array.from({ length: 3 }, (_, i) => receivable(`c${i}`));
    memory.rows.whatsAppBillingAutomation.push(
      automationRow({
        receivableIds: JSON.stringify(memory.rows.receivable.map((r) => r.id)),
        nextRunAt: "2020-01-01T00:00:00.000Z",
      }),
    );
    const body = await runAutomationNow();
    expect(body.sent + body.failed + body.skipped).toBe(3);
    expect(memory.rows.whatsAppBillingMessage).toHaveLength(3);
  });
});

describe("SQA HIS delivery history and retry", () => {
  function message(overrides: Record<string, unknown> = {}) {
    return {
      id: "m1",
      tenantId: TENANT_A,
      receivableId: "r0",
      status: "sent",
      partyName: "Noor Solutions",
      invoiceNo: "RCV-r0",
      phone: "923001234567",
      balanceAmount: 5000,
      createdAt: "2026-10-22T12:00:00.000Z",
      sentAt: "2026-10-22T13:00:00.000Z",
      templateId: "tpl",
      error: "",
      triggeredBy: "Manual · Admin",
      trigger: "manual",
      cycleKey: "manual:2026-10-22",
      ...overrides,
    };
  }

  it("HIS-001 orders history by newest createdAt and maps template names", async () => {
    memory.rows.whatsAppBillingMessage.push(
      message({ id: "older", createdAt: "2026-10-20T12:00:00.000Z", status: "failed", error: "x" }),
      message({ id: "newer", createdAt: "2026-10-23T12:00:00.000Z", status: "delivered", triggeredBy: "Automation · Rule" }),
    );
    const log = await listBillingLog(TENANT_A, { page: 1, pageSize: 10 });
    expect(log.rows[0]?.id).toBe("newer");
    expect(log.rows[0]?.templateName).toBe("Friendly reminder");
    expect(log.rows[1]?.status).toBe("failed");
  });

  it("HIS-002 distinct empty-state copy exists in history panel source", () => {
    expectSourceIncludes(HISTORY, "No matching messages", "No reminders sent yet");
  });

  it("HIS-003 HIS-004 search debounce and punctuation sanitization behavior", async () => {
    expectSourceIncludes(HISTORY, "setTimeout(() => { if (query !== q) write({ q: query }); }, 300)");
    memory.rows.whatsAppBillingMessage.push(message({ partyName: "Noor Solutions" }));
    const punct = await listBillingLog(TENANT_A, { q: "%%%" });
    expect(punct.rows).toHaveLength(0);
    const hit = await listBillingLog(TENANT_A, { q: "Noor" });
    expect(hit.total).toBe(1);
  });

  it("HIS-005 inclusive Karachi createdAt date filter", async () => {
    memory.rows.whatsAppBillingMessage.push(
      message({ id: "edge", createdAt: "2026-10-22T19:00:00.000Z" }),
      message({ id: "outside", createdAt: "2026-10-21T18:00:00.000Z" }),
    );
    const log = await listBillingLog(TENANT_A, { from: "2026-10-23", to: "2026-10-23" });
    expect(log.rows.map((r) => r.id)).toEqual(["edge"]);
  });

  it("HIS-006 inverted log dates surface start-date error in history loader source", () => {
    expectSourceIncludes(HISTORY, "The start date must be before the end date.");
  });

  it("HIS-007 status filters return only persisted delivery statuses", async () => {
    memory.rows.whatsAppBillingMessage.push(
      message({ id: "queued", status: "queued" }),
      message({ id: "read", status: "read" }),
    );
    const queued = await listBillingLog(TENANT_A, { status: "queued" });
    expect(queued.rows.every((r) => r.status === "queued")).toBe(true);
    const read = await listBillingLog(TENANT_A, { status: "read" });
    expect(read.rows).toHaveLength(1);
  });

  it("HIS-008 resets log page to 1 when filters change in history panel source", () => {
    expectSourceIncludes(HISTORY, "onLog({ page: 1, ...patch })");
  });

  it("HIS-009 pagination slices 120 logs consistently across page sizes", async () => {
    memory.rows.whatsAppBillingMessage = Array.from({ length: 120 }, (_, i) =>
      message({ id: `m-${i}`, createdAt: new Date(Date.UTC(2026, 0, 1, 0, 0, i)).toISOString() }),
    );
    for (const pageSize of [15, 25, 50, 100]) {
      const page1 = await listBillingLog(TENANT_A, { page: 1, pageSize });
      const page2 = await listBillingLog(TENANT_A, { page: 2, pageSize });
      expect(page1.rows.length).toBe(pageSize);
      expect(page1.total).toBe(120);
      expect(page2.rows[0]?.id).not.toBe(page1.rows[0]?.id);
    }
  });

  it("HIS-010 retry all failed is scoped to the current view in history panel source", () => {
    // The button lives in the "Needs attention" card; it retries only failed messages inside the active filters.
    expectSourceIncludes(HISTORY, "status: \"failed\", exportAll: true", "onRetry={() => void retryFailed()}");
  });

  it("HIS-011 export date uses the queued time in history panel source", () => {
    expectSourceIncludes(HISTORY, "showWhen(row.createdAt)");
  });

  it("HIS-012 desktop clamps and detail shows full delivery error text in source", () => {
    expectSourceIncludes(HISTORY, "line-clamp-2", "leading-relaxed");
  });

  it("HIS-013 trigger labels for manual automation and test sends", async () => {
    memory.rows.whatsAppBillingMessage.push(
      message({ id: "auto", triggeredBy: "Automation · Weekly", trigger: "automation" }),
      message({ id: "test", triggeredBy: "Test · Admin", trigger: "test", receivableId: null }),
    );
    const log = await listBillingLog(TENANT_A, { pageSize: 10 });
    expect(log.rows.find((r) => r.id === "auto")?.triggeredBy).toContain("Automation");
    expect(log.rows.find((r) => r.id === "test")?.triggeredBy).toContain("Test");
  });

  it("HIS-014 HIS-015 stats follow the selected day and count by queued day", async () => {
    memory.rows.whatsAppBillingMessage.push(
      message({ id: "filtered-out", createdAt: "2026-10-23T01:00:00.000Z", sentAt: "2026-10-23T02:00:00.000Z" }),
      message({
        id: "sent-today",
        createdAt: "2026-10-22T10:00:00.000Z",
        sentAt: "2026-10-23T03:00:00.000Z",
        status: "sent",
      }),
    );
    const now = new Date("2026-10-23T12:00:00.000Z");
    const log = await listBillingLog(TENANT_A, { status: "failed", from: "2020-01-01", to: "2020-01-02" });
    expect(log.rows).toHaveLength(0);
    // The stats ignore the status pill, so an empty window is empty for every status.
    const empty = await billingLogStats(TENANT_A, { from: "2020-01-01", to: "2020-01-02" }, now);
    expect(empty.summary.total).toBe(0);
    // Queued on Karachi 23 Oct (06:00 PKT): counted on the 23rd only.
    const day23 = await billingLogStats(TENANT_A, { from: "2026-10-23", to: "2026-10-23" }, now);
    expect(day23.summary.total).toBe(1);
    // Queued on Karachi 22 Oct (15:00 PKT) and sent on the 23rd: counted on the 22nd.
    const day22 = await billingLogStats(TENANT_A, { from: "2026-10-22", to: "2026-10-22" }, now);
    expect(day22.summary.total).toBe(1);
    expect(day22.summary.sent).toBe(1);
  });

  it("HIS-017 HIS-018 amount reminded counts each receivable once and excludes test rows", async () => {
    memory.rows.whatsAppBillingMessage.push(
      message({
        id: "a1",
        receivableId: "r0",
        balanceAmount: 500,
        createdAt: "2026-10-23T01:00:00.000Z",
        sentAt: "2026-10-23T02:00:00.000Z",
      }),
      message({
        id: "a2",
        receivableId: "r0",
        balanceAmount: 900,
        createdAt: "2026-10-23T03:00:00.000Z",
        sentAt: "2026-10-23T04:00:00.000Z",
      }),
      message({
        id: "test",
        receivableId: null,
        trigger: "test",
        balanceAmount: 1000,
        createdAt: "2026-10-23T05:00:00.000Z",
        sentAt: "2026-10-23T06:00:00.000Z",
      }),
    );
    const stats = await billingLogStats(TENANT_A, {});
    expect(stats.summary.amountReminded).toBe(900);
    expect(stats.summary.sent + stats.summary.delivered + stats.summary.read).toBe(3);
  });

  it("HIS-019 failed today uses createdAt when sentAt is missing", async () => {
    memory.rows.whatsAppBillingMessage.push(
      message({
        id: "fail",
        status: "failed",
        sentAt: null,
        createdAt: "2026-10-23T04:00:00.000Z",
        error: "Provider rejected",
      }),
    );
    const stats = await billingLogStats(TENANT_A, {});
    expect(stats.summary.failed).toBe(1);
  });

  it("HIS-020 skips retry when status is not failed", async () => {
    memory.rows.whatsAppBillingMessage.push(message({ id: "sent", status: "sent" }));
    const result = await retryBillingMessage(TENANT_A, "sent", "Admin", "user");
    expect(result).toMatchObject({ status: "skipped", error: /failed message/i });
    expect(sends.count).toBe(0);
  });

  it("HIS-021 retry skips ineligible receivable without marking original sent", async () => {
    memory.rows.receivable = [receivable("r0", { status: "paid" })];
    memory.rows.whatsAppBillingMessage.push(
      message({ id: "fail", status: "failed", cycleKey: "manual:2026-10-23" }),
    );
    const result = await retryBillingMessage(TENANT_A, "fail", "Admin", "user");
    expect(result.status).toBe("skipped");
    expect(memory.rows.whatsAppBillingMessage[0]?.status).toBe("failed");
    expect(sends.count).toBe(0);
  });

  it("HIS-022 HIS-023 retry reuses the same message row and cycle key", async () => {
    memory.rows.whatsAppBillingMessage.push(
      message({
        id: "fail",
        status: "failed",
        cycleKey: "auto:rule:2026-W43",
        trigger: "automation",
        automationId: "rule",
      }),
    );
    const result = await retryBillingMessage(TENANT_A, "fail", "Admin", "user");
    expect(result.status).toBe("sent");
    expect(memory.rows.whatsAppBillingMessage).toHaveLength(1);
    expect(memory.rows.whatsAppBillingMessage[0]?.cycleKey).toBe("auto:rule:2026-W43");
  });

  it("HIS-024 concurrent retry claims only one external send", async () => {
    memory.rows.whatsAppBillingMessage.push(message({ id: "fail", status: "failed" }));
    const results = await Promise.all([
      retryBillingMessage(TENANT_A, "fail", "Admin", "user"),
      retryBillingMessage(TENANT_A, "fail", "Admin", "user"),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual(["sent", "skipped"]);
    expect(sends.count).toBe(1);
  });

  describe("retry to a different number", () => {
    const toNumber = (overrides: Partial<Parameters<typeof retryBillingMessageToNumber>[0]> = {}) =>
      retryBillingMessageToNumber({
        tenantId: TENANT_A, messageId: "fail", phone: "0311 7654321", saveToContact: false,
        canEditClient: true, canEditParent: true, actor: "Admin", createdBy: "user", ...overrides,
      });
    const failedRow = () => memory.rows.whatsAppBillingMessage.push(
      message({ id: "fail", status: "failed", phone: "+923001234567", error: "not on whatsapp", cycleKey: "manual:2026-10-23" }),
    );

    it("HIS-NEW-01 sends the failed message to the new number and updates the same row", async () => {
      failedRow();
      const result = await toNumber();
      expect(result).toMatchObject({ status: "sent", saved: "none" });
      expect(sends.to).toEqual(["+923117654321"]);
      expect(memory.rows.whatsAppBillingMessage).toHaveLength(1);
      expect(memory.rows.whatsAppBillingMessage[0]?.phone).toBe("+923117654321");
      expect(memory.rows.receivable[0]?.contactPhone).toBe("03001234567");
    });

    it("HIS-NEW-02 saves the new number on the invoice contact only after a successful send", async () => {
      failedRow();
      const result = await toNumber({ saveToContact: true });
      expect(result).toMatchObject({ status: "sent", saved: "receivable" });
      expect(memory.rows.receivable[0]?.contactPhone).toBe("+923117654321");
    });

    it("HIS-NEW-03 does not overwrite the saved number when the send fails", async () => {
      failedRow();
      sends.failIds.add("r0");
      const result = await toNumber({ saveToContact: true });
      expect(result.status).not.toBe("sent");
      expect(memory.rows.receivable[0]?.contactPhone).toBe("03001234567");
    });

    it("HIS-NEW-04 rejects an invalid number without a provider call", async () => {
      failedRow();
      const result = await toNumber({ phone: "12345" });
      expect(result).toMatchObject({ status: "failed", error: /valid/i });
      expect(sends.count).toBe(0);
      expect(memory.rows.whatsAppBillingMessage[0]?.phone).toBe("+923001234567");
    });
  });

  it("HIS-025 missing template id fails retry without provider call", async () => {
    memory.rows.whatsAppBillingMessage.push(message({ id: "fail", status: "failed", templateId: null }));
    const result = await retryBillingMessage(TENANT_A, "fail", "Admin", "user");
    expect(result).toMatchObject({ status: "failed", error: /no template/i });
    expect(sends.count).toBe(0);
  });

  it("HIS-026 batch retry loop continues after errors in history panel source", () => {
    expectSourceIncludes(HISTORY, "for (const [index, item] of retryItems.entries())", "catch { failed++; }");
  });

  it("HIS-027 retry in-flight leave guard in history panel source", () => {
    expectSourceIncludes(HISTORY, "Messages are still retrying", "busy={busy}");
  });

  it("HIS-028 retries failed test sample on same id", async () => {
    memory.rows.whatsAppBillingMessage.push({
      id: "test-fail",
      tenantId: TENANT_A,
      receivableId: null,
      status: "failed",
      templateId: "tpl",
      phone: "03001234567",
      partyName: "Sample",
      invoiceNo: "SAMPLE",
      balanceAmount: 0,
      createdAt: "2026-10-23T00:00:00.000Z",
      sentAt: null,
      error: "fail",
      triggeredBy: "Test · Admin",
      trigger: "test",
      cycleKey: "test:uuid",
    });
    const result = await retryBillingMessage(TENANT_A, "test-fail", "Admin", "user");
    expect(result.status).toBe("sent");
    expect(memory.rows.whatsAppBillingMessage).toHaveLength(1);
    expect(String(memory.rows.whatsAppBillingMessage[0]?.triggeredBy)).toContain("Test");
  });

  it("HIS-029 Meta failure keeps one failed row with updated error", async () => {
    process.env.SQA_ACCOUNT_UNREADY = "1";
    memory.rows.whatsAppBillingMessage.push(message({ id: "fail", status: "failed", error: "old" }));
    const result = await retryBillingMessage(TENANT_A, "fail", "Admin", "user");
    expect(result.status).toBe("failed");
    expect(memory.rows.whatsAppBillingMessage).toHaveLength(1);
    expect(memory.rows.whatsAppBillingMessage[0]?.status).toBe("failed");
    expect(String(memory.rows.whatsAppBillingMessage[0]?.error).length).toBeGreaterThan(0);
  });

  it("HIS-030 retry rejects non-failed delivered rows", async () => {
    memory.rows.whatsAppBillingMessage.push(message({ id: "delivered", status: "delivered" }));
    const result = await retryBillingMessage(TENANT_A, "delivered", "Admin", "user");
    expect(result.status).toBe("skipped");
    expect(memory.rows.whatsAppBillingMessage[0]?.status).toBe("delivered");
  });
});
