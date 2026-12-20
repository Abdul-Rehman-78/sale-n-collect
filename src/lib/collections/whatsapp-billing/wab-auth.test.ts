import { beforeEach, describe, expect, it, vi } from "vitest";
import { revalidatePath } from "next/cache";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { billingDbMockExports, getBillingTestHarness } from "@/lib/collections/whatsapp-billing/testing/hoisted-memory";
import { ACTORS, TENANT_A, TENANT_B } from "@/lib/collections/whatsapp-billing/testing/actors";
import { PermissionDeniedError, requirePermission } from "@/lib/permissions/require";

const memory = getBillingTestHarness().memory;
const ctx = { actor: ACTORS["U-FULL"], role: "admin" as "admin" | "staff" | "superadmin" };

vi.mock("@/lib/db", () => billingDbMockExports());
vi.mock("@/lib/company-context", () => ({ resolveCompanyForTenant: async () => ({ name: "Amekit Sales and Collect" }) }));
vi.mock("@/lib/tenant-scope", () => ({ requireTenantId: async () => ctx.actor.tenantId }));
vi.mock("@/lib/permissions/session-guard", () => ({
  requireSessionPermissions: async () => ({
    user: {
      id: ctx.actor.userId,
      role: ctx.role,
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
  loadBillingDocumentPdf: async () => ({ ok: true, filename: "x.pdf", documentLabel: "Payment request", content: Buffer.from("p") }),
}));
vi.mock("@/lib/whatsapp/company-connection", () => ({
  resolveCompanyWhatsAppSendingAccount: async () => ({ status: "unavailable" }),
  loadCompanyWhatsAppConnection: async () => null,
}));
vi.mock("@/lib/collections/whatsapp-billing/party-send", () => ({
  sendBillingPartyDocument: vi.fn(async () => ({ ok: true, providerMessageId: "wamid.x" })),
}));

import { billingTemplate, receivable } from "@/lib/collections/whatsapp-billing/testing/fixtures";
import * as whatsappBillingActions from "@/actions/whatsapp-billing";
import {
  loadWhatsAppBilling,
  sendWhatsAppBillingOne,
  updateWhatsAppBillingPhone,
  retryWhatsAppBillingMessage,
  finishWhatsAppBillingRetries,
  sendWhatsAppBillingTest,
  saveWhatsAppBillingAutomation,
  runWhatsAppBillingAutomation,
} from "@/actions/whatsapp-billing";
import { isPermissionDenied } from "@/lib/permissions/session-guard";

function useActor(id: keyof typeof ACTORS, role: "admin" | "staff" | "superadmin" = "admin") {
  ctx.actor = ACTORS[id];
  ctx.role = role;
}

beforeEach(() => {
  memory.reset();
  useActor("U-FULL");
  memory.rows.whatsAppBillingTemplate.push(billingTemplate(), billingTemplate({ id: "tpl-b", tenantId: TENANT_B }));
  memory.rows.receivable.push(receivable("a1"), receivable("b1", { tenantId: TENANT_B }));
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

describe("WAB-A auth and tenant isolation", () => {
  it("WAB-A004 U-VIEW cannot sendWhatsAppBillingOne", async () => {
    useActor("U-VIEW");
    await expect(
      sendWhatsAppBillingOne({ receivableId: "a1", templateId: "tpl-friendly", cycleKey: "manual:2026-10-23" }),
    ).rejects.toSatisfy(isPermissionDenied);
    expect(memory.rows.whatsAppBillingMessage.filter((m) => m.receivableId === "a1" && m.status !== "failed")).toHaveLength(0);
  });

  it("WAB-A005 U-VIEW cannot updateWhatsAppBillingPhone", async () => {
    useActor("U-VIEW");
    await expect(updateWhatsAppBillingPhone("a1", "03009998877", false)).rejects.toSatisfy(isPermissionDenied);
    expect(memory.rows.receivable[0]?.contactPhone).toBe("03001234567");
  });

  it("WAB-A006 U-VIEW cannot retryWhatsAppBillingMessage", async () => {
    useActor("U-VIEW");
    await expect(retryWhatsAppBillingMessage("msg-fail")).rejects.toSatisfy(isPermissionDenied);
  });

  it("batch retries skip the page refresh and refresh once at the end", async () => {
    vi.mocked(revalidatePath).mockClear();
    await retryWhatsAppBillingMessage("msg-missing", { refresh: false });
    await retryWhatsAppBillingMessage("msg-missing", { refresh: false });
    expect(revalidatePath).not.toHaveBeenCalled();
    await finishWhatsAppBillingRetries();
    expect(revalidatePath).toHaveBeenCalledTimes(1);
    expect(revalidatePath).toHaveBeenCalledWith("/collections/whatsapp");
  });

  it("a single retry still refreshes the page", async () => {
    vi.mocked(revalidatePath).mockClear();
    await retryWhatsAppBillingMessage("msg-missing");
    expect(revalidatePath).toHaveBeenCalledTimes(1);
  });

  it("U-VIEW cannot finishWhatsAppBillingRetries", async () => {
    useActor("U-VIEW");
    vi.mocked(revalidatePath).mockClear();
    await expect(finishWhatsAppBillingRetries()).rejects.toSatisfy(isPermissionDenied);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("WAB-A007 U-VIEW cannot sendWhatsAppBillingTest", async () => {
    useActor("U-VIEW");
    await expect(sendWhatsAppBillingTest("tpl-friendly", "03001234567")).rejects.toSatisfy(isPermissionDenied);
  });

  it("WAB-A008 U-SEND cannot saveWhatsAppBillingAutomation", async () => {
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
    expect(memory.rows.whatsAppBillingAutomation).toHaveLength(0);
  });

  it("WAB-A009 U-AUTO cannot sendWhatsAppBillingOne or update contact", async () => {
    useActor("U-AUTO");
    await expect(
      sendWhatsAppBillingOne({ receivableId: "a1", templateId: "tpl-friendly", cycleKey: "manual:2026-10-23" }),
    ).rejects.toSatisfy(isPermissionDenied);
    await expect(updateWhatsAppBillingPhone("a1", "03001112233", false)).rejects.toSatisfy(isPermissionDenied);
  });

  it("WAB-A010 U-AUTO can save automation without send permission", async () => {
    useActor("U-AUTO");
    await saveWhatsAppBillingAutomation({
      name: "Weekly",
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
    });
    expect(memory.rows.whatsAppBillingAutomation).toHaveLength(1);
  });

  it("WAB-A014 WAB-A015 tenant A loadWhatsAppBilling never returns tenant B rows", async () => {
    useActor("U-VIEW");
    const data = await loadWhatsAppBilling({});
    expect(data.rows.every((row) => row.id !== "b1")).toBe(true);
    expect(data.rows.map((row) => row.id)).toEqual(["a1"]);
  });

  it("WAB-A016 send on tenant B receivable from tenant A session is skipped not sent", async () => {
    useActor("U-SEND");
    const result = await sendWhatsAppBillingOne({
      receivableId: "b1",
      templateId: "tpl-friendly",
      cycleKey: "manual:2026-10-23",
    });
    expect(result.status).toBe("skipped");
    expect(memory.rows.whatsAppBillingMessage.filter((m) => m.receivableId === "b1")).toHaveLength(0);
  });

  it("WAB-A017 tenant B template on tenant A receivable fails without outbound row", async () => {
    useActor("U-SEND");
    const result = await sendWhatsAppBillingOne({
      receivableId: "a1",
      templateId: "tpl-b",
      cycleKey: "manual:2026-10-23",
    });
    expect(result.status).toBe("failed");
    expect(memory.rows.whatsAppBillingMessage.filter((m) => m.receivableId === "a1" && m.id !== "msg-fail")).toHaveLength(0);
  });

  it("WAB-A018 updateWhatsAppBillingPhone on tenant B receivable throws", async () => {
    useActor("U-SEND");
    await expect(updateWhatsAppBillingPhone("b1", "03007776655", false)).rejects.toThrow(/not found/i);
    expect(memory.rows.receivable[1]?.contactPhone).toBe("03001234567");
  });

  it("WAB-A019 retryWhatsAppBillingMessage on tenant B message fails closed", async () => {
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

  it("WAB-A021 runWhatsAppBillingAutomation on foreign automation id fails", async () => {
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
    useActor("U-AUTO");
    await expect(runWhatsAppBillingAutomation("rule-b")).rejects.toThrow();
  });

  it("WAB-A027 WhatsApp API cost actions are not exposed on company billing", () => {
    expect("loadWhatsAppBillingCost" in whatsappBillingActions).toBe(false);
    expect("exportWhatsAppBillingCostExcel" in whatsappBillingActions).toBe(false);
    expect("saveWhatsAppCostExchangeRate" in whatsappBillingActions).toBe(false);
  });
});
