import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { billingDbMockExports, getBillingTestHarness } from "@/lib/collections/whatsapp-billing/testing/hoisted-memory";

const memory = getBillingTestHarness().memory;
const session = vi.hoisted(() => ({ tenantId: "tenant-a" }));

vi.mock("@/lib/db", () => billingDbMockExports());
vi.mock("@/lib/company-context", () => ({ resolveCompanyForTenant: async () => ({ name: "Amekit Sales and Collect" }) }));
vi.mock("@/lib/tenant-scope", () => ({
  requireTenantId: async () => session.tenantId,
  runUnscoped: (fn: () => unknown) => fn(),
}));
vi.mock("@/lib/permissions/session-guard", () => ({
  requireSessionPermissions: async () => ({
    user: { id: "u1", role: "admin", tenantId: session.tenantId, email: "a@t.com", name: "Admin" },
    permissions: {
      keys: new Set([
        "collections.receivables.view",
        "collections.whatsapp.view",
        "collections.whatsapp.send",
      ]),
      isSuperadminBypass: false,
    },
  }),
  guardPermission: (key: string, perms: { keys: Set<string> }) => {
    if (!perms.keys.has(key)) {
      const err = new Error("denied");
      err.name = "PermissionDeniedError";
      throw err;
    }
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/collections/whatsapp-billing/document-pdf", () => ({
  loadBillingDocumentPdf: async () => ({
    ok: true,
    filename: "RCV.pdf",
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
vi.mock("@/lib/collections/whatsapp-billing/party-send", () => ({
  sendBillingPartyDocument: vi.fn(async () => {
    const row = memory.rows.whatsAppBillingMessage.at(-1);
    if (row) {
      row.status = "delivered";
      row.providerMessageId = "wamid.new";
    }
    return { ok: true, providerMessageId: "wamid.new" };
  }),
}));

import { billingAgeDays } from "@/lib/collections/whatsapp-billing/billing-age";
import { KARACHI_CLOCK } from "@/lib/collections/whatsapp-billing/testing/clock";
import { billingTemplate, receivable } from "@/lib/collections/whatsapp-billing/testing/fixtures";
import { manualCycleKey } from "@/lib/collections/whatsapp-billing/schedule";
import { sendWhatsAppBillingOne } from "@/actions/whatsapp-billing";
import * as service from "@/lib/collections/whatsapp-billing/service";

beforeEach(() => {
  memory.reset();
  vi.useFakeTimers();
  vi.setSystemTime(KARACHI_CLOCK.defaultNow);
  memory.rows.whatsAppBillingTemplate.push(billingTemplate());
  memory.rows.receivable.push(receivable("rcv-1"));
});

afterEach(() => vi.useRealTimers());

describe("WAB regression oracles", () => {
  it("WAB-A022 server ignores forged manual cycleKey on sendWhatsAppBillingOne", async () => {
    vi.setSystemTime(KARACHI_CLOCK.defaultNow);
    const expectedKey = manualCycleKey(new Date());
    await sendWhatsAppBillingOne({
      receivableId: "rcv-1",
      templateId: "tpl-friendly",
      cycleKey: "manual:2099-01-01",
    });
    expect(memory.rows.whatsAppBillingMessage[0]?.cycleKey).toBe(expectedKey);
  });

  it("WAB-C018 WAB-C019 Karachi calendar age avoids UTC off-by-one at day boundary", async () => {
    memory.rows.receivable = [receivable("age", { dueDate: "2026-10-22" })];
    vi.setSystemTime(KARACHI_CLOCK.endOfOct22);
    let row = (await service.listBillingWorkspace("tenant-a", {})).rows[0];
    expect(row?.ageDays).toBe(0);

    vi.setSystemTime(KARACHI_CLOCK.startOfOct23);
    row = (await service.listBillingWorkspace("tenant-a", {})).rows[0];
    expect(row?.ageDays).toBe(1);
    expect(billingAgeDays("2026-10-22", KARACHI_CLOCK.startOfOct23)).toBe(1);
  });

  it("WAB-T008 post-send update does not regress delivered to sent", async () => {
    await service.sendBillingReminder({
      tenantId: "tenant-a",
      receivableId: "rcv-1",
      templateId: "tpl-friendly",
      cycleKey: manualCycleKey(new Date()),
      trigger: "manual",
      triggeredBy: "Admin",
      createdBy: "u1",
    });
    const row = memory.rows.whatsAppBillingMessage.at(-1);
    expect(row?.status).toBe("delivered");
    expect(row?.providerMessageId).toBe("wamid.new");
  });
});
