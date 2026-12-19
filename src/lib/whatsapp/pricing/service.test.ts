import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;

const state = vi.hoisted(() => ({
  connection: null as null | Record<string, unknown>,
  billingMessages: [] as Row[],
  billingTemplates: [] as Row[],
  inboxMessages: [] as Row[],
  conversations: [] as Row[],
  inboxReceipts: [] as Row[],
  usageEvents: [] as Row[],
  appSettings: [] as Row[],
  metaFetchCalls: 0,
}));

vi.mock("@/lib/whatsapp/company-connection", () => ({
  loadCompanyWhatsAppConnection: async () => state.connection,
}));

vi.mock("@/lib/security/llm-secrets-crypto", () => ({
  decryptLlmSecret: (v: string) => v,
}));

vi.mock("@/lib/tenant-scope", () => ({
  runUnscoped: <T,>(fn: () => Promise<T>) => fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    appSetting: {
      findFirst: async ({ where }: { where: { tenantId: string; key: string } }) =>
        state.appSettings.find((r) => r.tenantId === where.tenantId && r.key === where.key) ?? null,
      findMany: async ({ where }: { where: { tenantId: string; key: { in: string[] } } }) =>
        state.appSettings.filter(
          (r) => r.tenantId === where.tenantId && where.key.in.includes(String(r.key)),
        ),
      update: async ({ where, data }: { where: { id: string }; data: { value: string } }) => {
        const row = state.appSettings.find((r) => r.id === where.id);
        if (row) row.value = data.value;
        return row;
      },
      create: async ({ data }: { data: { tenantId: string; key: string; value: string } }) => {
        const row = { id: `set-${state.appSettings.length + 1}`, ...data };
        state.appSettings.push(row);
        return row;
      },
    },
    whatsAppBillingTemplate: {
      findMany: async ({ where }: { where: { tenantId: string } }) =>
        state.billingTemplates.filter((r) => r.tenantId === where.tenantId),
    },
    whatsAppBillingMessage: {
      findMany: async () => state.billingMessages,
    },
  },
}));

function makeSupabaseTable(tableName: string) {
  const filters: Array<(row: Row) => boolean> = [];
  let rangeBounds: [number, number] | null = null;

  const sourceRows = (): Row[] => {
    switch (tableName) {
      case "WhatsAppBillingMessage":
        return state.billingMessages;
      case "WhatsAppInboxMessage":
        return state.inboxMessages;
      case "WhatsAppConversation":
        return state.conversations;
      case "WhatsAppInboxReceipt":
        return state.inboxReceipts;
      case "WhatsAppApiUsageEvent":
        return state.usageEvents;
      default:
        return [];
    }
  };

  const execute = async () => {
    let rows = sourceRows().filter((row) => filters.every((fn) => fn(row)));
    rows = rows.sort((a, b) => String(a.createdAt ?? "").localeCompare(String(b.createdAt ?? "")));
    if (rangeBounds) {
      rows = rows.slice(rangeBounds[0], rangeBounds[1] + 1);
    }
    return { data: rows, error: null };
  };

  const chain = {
    select: () => chain,
    eq: (col: string, val: unknown) => {
      filters.push((row) => row[col] === val);
      return chain;
    },
    gte: (col: string, val: string) => {
      filters.push((row) => String(row[col] ?? "") >= val);
      return chain;
    },
    lt: (col: string, val: string) => {
      filters.push((row) => String(row[col] ?? "") < val);
      return chain;
    },
    in: (col: string, vals: unknown[]) => {
      filters.push((row) => vals.includes(row[col]));
      return chain;
    },
    order: () => chain,
    range: (from: number, to: number) => {
      rangeBounds = [from, to];
      return execute();
    },
    then: (resolve: (value: { data: Row[]; error: null }) => void) => execute().then(resolve),
  };
  return chain;
}

vi.mock("@/lib/supabase/server", () => ({
  getSupabaseServiceRole: () => ({
    from: (table: string) => makeSupabaseTable(table),
  }),
}));

import {
  loadOrganizationWhatsAppCost,
  saveTenantExchangeRate,
  saveTenantPricingSettings,
} from "./service";

describe("organization WhatsApp cost service", () => {
  beforeEach(() => {
    vi.stubEnv("SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "srv-key");
    state.connection = null;
    state.billingMessages = [];
    state.billingTemplates = [];
    state.inboxMessages = [];
    state.conversations = [];
    state.inboxReceipts = [];
    state.usageEvents = [];
    state.appSettings = [];
    state.metaFetchCalls = 0;
  });

  it("enforces strict tenant isolation for platform accounts and never calls Meta API", async () => {
    const fetchImpl = vi.fn(async () => {
      state.metaFetchCalls += 1;
      return new Response("{}", { status: 200 });
    });

    state.billingTemplates.push({
      id: "tpl-1",
      tenantId: "tenant-a",
      name: "Friendly reminder",
      metaTemplateName: "erp_party_document",
    });

    state.billingMessages.push(
      {
        id: "m1",
        tenantId: "tenant-a",
        phone: "+923001112233",
        status: "delivered",
        providerMessageId: "wamid.1",
        templateId: "tpl-1",
        createdAt: "2026-11-10T10:00:00.000Z",
      },
      // Cross-tenant row MUST be excluded
      {
        id: "m-other",
        tenantId: "tenant-b",
        phone: "+923009998877",
        status: "delivered",
        providerMessageId: "wamid.other",
        templateId: "tpl-1",
        createdAt: "2026-11-10T10:00:00.000Z",
      },
    );

    const report = await loadOrganizationWhatsAppCost({
      tenantId: "tenant-a",
      month: "2026-11",
      now: new Date("2026-11-15T07:00:00.000Z"),
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    expect(fetchImpl).not.toHaveBeenCalled();
    expect(report.source).toBe("erp_estimated");
    expect(report.accountSource).toBe("platform");
    expect(report.wabaScope).toBe("tenant_local");
    expect(report.totals.billable).toBe(1);
    expect(report.costToDate).toBe(0.015);
  });

  it("deduplicates overlapping wamid across billing, inbox, and usage events while preserving whole-org usage", async () => {
    state.connection = {
      tenantId: "tenant-a",
      accountSource: "own",
      health: "failing", // Forces local fallback cleanly
      wabaId: "",
      phoneNumberId: "phone-a",
      displayPhoneNumber: "+923001234567",
      accessTokenEncrypted: "",
    };

    state.billingTemplates.push({
      id: "tpl-1",
      tenantId: "tenant-a",
      name: "Friendly reminder",
      metaTemplateName: "erp_party_document",
    });

    // Message 1: logged in BOTH WhatsAppBillingMessage and WhatsAppInboxMessage (should count ONCE as PK utility $0.0150)
    state.billingMessages.push({
      id: "b1",
      tenantId: "tenant-a",
      phone: "+923001112233",
      status: "delivered",
      providerMessageId: "wamid.dup",
      templateId: "tpl-1",
      createdAt: "2026-11-05T10:00:00.000Z",
    });
    state.conversations.push({ id: "conv-1", tenantId: "tenant-a", recipient: "923001112233" });
    state.inboxMessages.push({
      id: "inb-1",
      tenantId: "tenant-a",
      conversationId: "conv-1",
      direction: "outbound",
      providerMessageId: "wamid.dup",
      status: "delivered",
      payload: { type: "template", template: { name: "erp_party_document" } },
      createdAt: "2026-11-05T10:00:01.000Z",
    });

    // Message 2: free-form service reply in inbox (first 1,000/mo = $0 free)
    state.inboxMessages.push({
      id: "inb-2",
      tenantId: "tenant-a",
      conversationId: "conv-1",
      direction: "outbound",
      providerMessageId: "wamid.svc",
      status: "delivered",
      payload: { type: "text", text: "Received, thank you!" },
      createdAt: "2026-11-05T11:00:00.000Z",
    });

    // Inbound message must never be counted as outbound API spend
    state.inboxMessages.push({
      id: "inb-in",
      tenantId: "tenant-a",
      conversationId: "conv-1",
      direction: "inbound",
      providerMessageId: "wamid.inbound",
      status: "received",
      payload: { type: "text", text: "Hello" },
      createdAt: "2026-11-05T10:30:00.000Z",
    });

    // Message with webhook pricingBillable: false (e.g. Free Entry Point) must count as free ($0)
    state.inboxMessages.push({
      id: "inb-fep",
      tenantId: "tenant-a",
      conversationId: "conv-1",
      direction: "outbound",
      providerMessageId: "wamid.fep",
      status: "delivered",
      payload: { type: "template", template: { name: "erp_party_document" } },
      createdAt: "2026-11-05T12:00:00.000Z",
    });
    state.inboxReceipts.push({
      tenantId: "tenant-a",
      providerMessageId: "wamid.fep",
      status: "delivered",
      pricingBillable: false,
      pricingCategory: "utility",
    });

    // Message 3: SA document send logged in WhatsAppApiUsageEvent ($0.0107)
    state.usageEvents.push({
      id: "u-1",
      tenantId: "tenant-a",
      providerMessageId: "wamid.sa-doc",
      recipient: "966501234567",
      templateName: "erp_document_pdf",
      category: "utility",
      status: "delivered",
      createdAt: "2026-11-06T08:00:00.000Z",
    });

    // Message 4: Payment thanks, approved by Meta as Utility ($0.0150)
    state.billingMessages.push({
      id: "b2",
      tenantId: "tenant-a",
      phone: "+923001112233",
      status: "read",
      providerMessageId: "wamid.mkt",
      templateId: null,
      documentKind: "payment_thanks",
      trigger: "payment_thanks",
      createdAt: "2026-11-07T08:00:00.000Z",
    });

    // Message 5: Failed message ($0) and dryrun ($0 ignored)
    state.billingMessages.push(
      {
        id: "b3",
        tenantId: "tenant-a",
        phone: "+923001112233",
        status: "failed",
        providerMessageId: "wamid.fail",
        templateId: "tpl-1",
        createdAt: "2026-11-07T09:00:00.000Z",
      },
      {
        id: "b4",
        tenantId: "tenant-a",
        phone: "+923001112233",
        status: "sent",
        providerMessageId: "dryrun_123",
        templateId: "tpl-1",
        createdAt: "2026-11-07T09:05:00.000Z",
      },
    );

    const savedRate = await saveTenantExchangeRate("tenant-a", 280);
    expect(savedRate).toBe(280);

    const report = await loadOrganizationWhatsAppCost({
      tenantId: "tenant-a",
      month: "2026-11",
      now: new Date("2026-11-11T00:00:00.000Z"),
    });

    expect(report.usdToPkrRate).toBe(280);
    expect(report.exchangeRateSource).toBe("company");
    expect(report.intlTaxPct).toBe(8);
    expect(report.intlTaxSource).toBe("default");

    const savedPricing = await saveTenantPricingSettings("tenant-a", 280, 9);
    expect(savedPricing).toEqual({ rate: 280, intlTaxPct: 9 });

    const updated = await loadOrganizationWhatsAppCost({
      tenantId: "tenant-a",
      month: "2026-11",
      now: new Date("2026-11-11T00:00:00.000Z"),
    });

    expect(updated.usdToPkrRate).toBe(280);
    expect(updated.intlTaxPct).toBe(9);
    expect(updated.intlTaxSource).toBe("company");
    expect(report.totals.billable).toBe(3); // wamid.dup + wamid.sa-doc + wamid.mkt
    expect(report.totals.free).toBe(2); // wamid.svc + wamid.fep (pricingBillable=false)
    expect(report.totals.failed).toBe(1); // wamid.fail
    expect(report.freeServiceAllowance.used).toBe(1);
    // 0.0150 (PK util) + 0.0107 (SA util) + 0.0150 (PK util payment thanks) = 0.0407
    expect(report.costToDate).toBe(0.0407);
  });

  it("uses Meta live billing data when own WABA is ready", async () => {
    state.connection = {
      tenantId: "tenant-a",
      accountSource: "own",
      health: "ready",
      wabaId: "waba-a",
      phoneNumberId: "phone-a",
      displayPhoneNumber: "+923001234567",
      accessTokenEncrypted: "tok-a",
    };

    const fetchImpl = vi.fn(async () =>
      new Response(
        JSON.stringify({
          currency: "USD",
          pricing_analytics: {
            data: [
              {
                data_points: [
                  {
                    start: Math.floor(new Date("2026-11-05T10:00:00.000Z").getTime() / 1000),
                    end: Math.floor(new Date("2026-11-06T10:00:00.000Z").getTime() / 1000),
                    country: "PK",
                    pricing_category: "UTILITY",
                    pricing_type: "REGULAR",
                    phone_number: "+923001234567",
                    volume: 200,
                    cost: 3.0,
                  },
                ],
              },
            ],
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const report = await loadOrganizationWhatsAppCost({
      tenantId: "tenant-a",
      month: "2026-11",
      now: new Date("2026-11-11T00:00:00.000Z"),
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    expect(fetchImpl).toHaveBeenCalledTimes(2); // current + previous month
    expect(report.source).toBe("meta_actual");
    expect(report.costToDate).toBe(3.0);
    expect(report.totals.billable).toBe(200);
    expect(report.projectedMonthTotal).toBeGreaterThan(3.0);
  });
});
