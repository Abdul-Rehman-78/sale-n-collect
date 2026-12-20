import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { billingDbMockExports, getBillingTestHarness } from "@/lib/collections/whatsapp-billing/testing/hoisted-memory";

const memory = getBillingTestHarness().memory;

vi.mock("@/lib/db", () => billingDbMockExports());
vi.mock("@/lib/company-context", () => ({ resolveCompanyForTenant: async () => ({ name: "Amekit Sales and Collect" }) }));
vi.mock("@/lib/collections/whatsapp-billing/document-pdf", () => ({
  loadBillingDocumentPdf: async () => ({ ok: true, filename: "RCV.pdf", documentLabel: "Payment request", content: Buffer.from("p") }),
}));
vi.mock("@/lib/collections/whatsapp-billing/party-send", () => ({
  sendBillingPartyDocument: vi.fn(async ({ values }: { values: { documentNumber: string } }) =>
    Number(values.documentNumber.replace("RCV-", "")) < 5
      ? { ok: false, error: "Provider rejected", retryable: false }
      : { ok: true, providerMessageId: "wamid.auto" },
  ),
}));
vi.mock("@/lib/whatsapp/company-connection", () => ({ resolveCompanyWhatsAppSendingAccount: async () => ({ status: "unavailable" }) }));
vi.mock("@/lib/whatsapp/meta-message-templates", () => ({
  getMetaMessageTemplateDefinition: async () => null,
  getMetaMessageTemplateDefinitionForWaba: async () => null,
}));

import { KARACHI_CLOCK } from "@/lib/collections/whatsapp-billing/testing/clock";
import { receivable, billingTemplate } from "@/lib/collections/whatsapp-billing/testing/fixtures";
import * as service from "@/lib/collections/whatsapp-billing/service";

function automation(overrides: Record<string, unknown> = {}) {
  return {
    id: "rule",
    tenantId: "tenant-a",
    name: "Weekly reminders",
    frequency: "weekly",
    weekday: 1,
    dayOfMonth: 1,
    timeOfDay: "09:00",
    timezone: "Asia/Karachi",
    audience: "selected",
    receivableIds: '["a"]',
    filtersJson: "{}",
    templateId: "tpl",
    isActive: true,
    lastRunAt: null,
    nextRunAt: "2026-10-19T04:00:00.000Z",
    ...overrides,
  };
}

beforeEach(() => {
  memory.reset();
  vi.useFakeTimers();
  vi.setSystemTime(KARACHI_CLOCK.defaultNow);
  memory.rows.whatsAppBillingTemplate.push(billingTemplate({ id: "tpl" }));
});

afterEach(() => vi.useRealTimers());

describe("WAB-M/N/O/P automations", () => {
  it("WAB-M001 WAB-O001 40-row continuation without retrying prior failures", async () => {
    memory.rows.receivable = Array.from({ length: 45 }, (_, i) => receivable(String(i)));
    memory.rows.whatsAppBillingAutomation.push(
      automation({ receivableIds: JSON.stringify(memory.rows.receivable.map((row) => row.id)) }),
    );
    const firstPromise = service.runBillingAutomationNow("tenant-a", "rule", "Admin", "user");
    await vi.runAllTimersAsync();
    const first = await firstPromise;
    expect(first).toMatchObject({ sent: 35, failed: 5, incomplete: true });
    const secondPromise = service.runBillingAutomationNow("tenant-a", "rule", "Admin", "user");
    await vi.runAllTimersAsync();
    expect(await secondPromise).toMatchObject({ sent: 5, failed: 0, incomplete: false });
    expect(memory.rows.whatsAppBillingMessage).toHaveLength(45);
  });

  it("WAB-P001 paused automation ignored by runDueBillingAutomations", async () => {
    memory.rows.whatsAppBillingAutomation.push(automation({ isActive: false, nextRunAt: "2020-01-01T00:00:00.000Z" }));
    memory.rows.receivable.push(receivable("a"));
    const result = await service.runDueBillingAutomations();
    expect(result.ran).toBe(0);
    expect(memory.rows.whatsAppBillingMessage).toHaveLength(0);
  });
});
