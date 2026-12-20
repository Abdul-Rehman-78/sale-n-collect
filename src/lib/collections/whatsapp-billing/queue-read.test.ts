import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { billingDbMockExports, getBillingTestHarness } from "@/lib/collections/whatsapp-billing/testing/hoisted-memory";

const memory = getBillingTestHarness().memory;

vi.mock("@/lib/db", () => billingDbMockExports());
vi.mock("@/lib/company-context", () => ({ resolveCompanyForTenant: async () => ({ name: "Amekit Sales and Collect" }) }));
vi.mock("@/lib/collections/whatsapp-billing/document-pdf", () => ({
  loadBillingDocumentPdf: async () => ({ ok: true, filename: "RCV.pdf", documentLabel: "Payment request", content: Buffer.from("p") }),
}));
vi.mock("@/lib/collections/whatsapp-billing/party-send", () => ({
  sendBillingPartyDocument: vi.fn(async () => ({ ok: true, providerMessageId: "wamid.x" })),
}));
vi.mock("@/lib/whatsapp/company-connection", () => ({ resolveCompanyWhatsAppSendingAccount: async () => ({ status: "unavailable" }) }));
vi.mock("@/lib/whatsapp/meta-message-templates", () => ({
  getMetaMessageTemplateDefinition: async () => null,
  getMetaMessageTemplateDefinitionForWaba: async () => null,
}));

import { db } from "@/lib/db";
import { KARACHI_CLOCK } from "@/lib/collections/whatsapp-billing/testing/clock";
import { billingTemplate, receivable } from "@/lib/collections/whatsapp-billing/testing/fixtures";
import { TENANT_A } from "@/lib/collections/whatsapp-billing/testing/actors";
import { clearBillingQueueCache, listBillingWorkspace } from "@/lib/collections/whatsapp-billing/service";

type RpcDb = { rpc?: (fn: string, args: Record<string, unknown>) => Promise<unknown> };

beforeEach(() => {
  memory.reset();
  clearBillingQueueCache();
  delete (db as RpcDb).rpc;
  vi.useFakeTimers();
  vi.setSystemTime(KARACHI_CLOCK.defaultNow);
  memory.rows.whatsAppBillingTemplate.push(billingTemplate());
});

afterEach(() => {
  delete (db as RpcDb).rpc;
  clearBillingQueueCache();
  vi.useRealTimers();
});

describe("billing queue read", () => {
  it("maps the page rpc to the same page, summary, and invoice number as the scanner", async () => {
    memory.requireExplicitInvoices = true;
    memory.rows.receivable = [
      receivable("a", { partyName: "Noor Solutions", dueDate: "2026-09-25" }),
      receivable("b", { partyName: "Other Co", dueDate: "2026-10-01" }),
      receivable("paid", { status: "paid", amountPaid: 5000 }),
    ];
    memory.rows.collectionInvoice.push({
      id: "inv-a",
      tenantId: TENANT_A,
      receivableId: "a",
      invoiceNo: "COL-A",
      status: "final",
      mergedIntoId: null,
      createdAt: "2026-09-02T00:00:00.000Z",
    });
    memory.rows.whatsAppBillingMessage.push({
      id: "msg-a",
      tenantId: TENANT_A,
      receivableId: "a",
      status: "read",
      sentAt: "2026-09-03T00:00:00.000Z",
      createdAt: "2026-09-03T00:00:00.000Z",
    });

    const fallback = await listBillingWorkspace(TENANT_A, { pageSize: 15 });
    (db as RpcDb).rpc = async (fn) => {
      expect(fn).toBe("billing_queue_page");
      return {
        truncated: false,
        searchCapped: false,
        total: 2,
        parties: ["Other Co", "Noor Solutions"],
        employees: [],
        summaryRows: [
          {
            id: "a",
            referenceNo: "RCV-a",
            partyType: "company",
            partyName: "Noor Solutions",
            contactPhone: "03001234567",
            doNotMessage: false,
            invoiceDate: "2026-09-01",
            dueDate: "2026-09-25",
            amountTotal: 5000,
            amountPaid: 0,
            status: "pending",
            hasInvoice: true,
          },
          {
            id: "b",
            referenceNo: "RCV-b",
            partyType: "company",
            partyName: "Other Co",
            contactPhone: "03001234567",
            doNotMessage: false,
            invoiceDate: "2026-09-01",
            dueDate: "2026-10-01",
            amountTotal: 5000,
            amountPaid: 0,
            status: "pending",
            hasInvoice: false,
          },
        ],
        rows: [
          {
            id: "a",
            referenceNo: "RCV-a",
            partyType: "company",
            partyName: "Noor Solutions",
            contactPhone: "03001234567",
            doNotMessage: false,
            invoiceDate: "2026-09-01",
            dueDate: "2026-09-25",
            amountTotal: 5000,
            amountPaid: 0,
            status: "pending",
            invoiceNo: "COL-A",
            messageStatus: "read",
            sentAt: "2026-09-03T00:00:00.000Z",
          },
          {
            id: "b",
            referenceNo: "RCV-b",
            partyType: "company",
            partyName: "Other Co",
            contactPhone: "03001234567",
            doNotMessage: false,
            invoiceDate: "2026-09-01",
            dueDate: "2026-10-01",
            amountTotal: 5000,
            amountPaid: 0,
            status: "pending",
            invoiceNo: null,
            messageStatus: null,
            sentAt: null,
          },
        ],
      };
    };
    clearBillingQueueCache(TENANT_A);
    const fast = await listBillingWorkspace(TENANT_A, { pageSize: 15 });

    expect(fast.summary).toEqual(fallback.summary);
    expect(fast.total).toBe(fallback.total);
    expect(fast.rows.map((row) => row.id)).toEqual(fallback.rows.map((row) => row.id));
    expect(fast.rows.map((row) => row.invoiceNo)).toEqual(fallback.rows.map((row) => row.invoiceNo));
    expect(fast.rows.map((row) => row.whatsappStatus)).toEqual(fallback.rows.map((row) => row.whatsappStatus));
    expect(fast.parties).toEqual(fallback.parties);
    expect(fast.rows.find((row) => row.id === "a")?.invoiceNo).toBe("COL-A");
  });

  it("sends search, sort, and pagination to the page rpc with full-match summary totals", async () => {
    const pageRows = [{
      id: "r25",
      referenceNo: "RCV-25",
      partyType: "company",
      partyName: "Party 25",
      contactPhone: "03001234567",
      doNotMessage: false,
      invoiceDate: "2026-09-01",
      dueDate: "2026-10-01",
      amountTotal: 1000,
      amountPaid: 0,
      status: "pending",
      hasInvoice: true,
    }];
    let received: Record<string, unknown> | null = null;
    (db as RpcDb).rpc = async (fn, args) => {
      expect(fn).toBe("billing_queue_page");
      received = args;
      return {
        truncated: false,
        searchCapped: false,
        total: 26,
        summary: { outstanding: 26_000, readyCount: 1, overdueCount: 0, blockedCount: 0 },
        parties: [],
        employees: [],
        rows: [{ ...pageRows[0], parentId: null, invoiceNo: "COL-25", messageStatus: null, sentAt: null }],
      };
    };

    const result = await listBillingWorkspace(TENANT_A, {
      q: "ab",
      page: 2,
      pageSize: 15,
      sort: "partyName",
      dir: "desc",
    });

    expect(received).toMatchObject({
      p_tenant_id: TENANT_A,
      p_filters: { q: "ab", page: 2, pageSize: 15, sort: "partyName", dir: "desc" },
    });
    expect(result.rows.map((row) => row.id)).toEqual(["r25"]);
    expect(result.total).toBe(26);
    expect(result.summary.outstanding).toBe(26_000);
    expect(result.summary.readyCount).toBe(1);
  });

  it("uses fuzzy page results only after exact results are empty, and makes them read-only", async () => {
    const calls: Array<{ fn: string; args: Record<string, unknown> }> = [];
    (db as RpcDb).rpc = async (fn, args) => {
      calls.push({ fn, args });
      if (fn === "billing_queue_page") {
        return {
          truncated: false,
          searchCapped: false,
          total: 0,
          summary: { outstanding: 0, readyCount: 0, overdueCount: 0, blockedCount: 0 },
          parties: [],
          employees: [],
          rows: [],
        };
      }
      expect(fn).toBe("billing_queue_fuzzy_page");
      return {
        truncated: false,
        searchCapped: false,
        total: 2,
        suggestion: "Noor Solutions",
        summary: { outstanding: 7000, readyCount: 2, overdueCount: 1, blockedCount: 0 },
        parties: [],
        employees: [],
        rows: [{
          id: "close-1",
          referenceNo: "RCV-close-1",
          partyType: "company",
          partyName: "Noor Solutions",
          contactPhone: "03001234567",
          doNotMessage: false,
          invoiceDate: "2026-09-01",
          dueDate: "2026-10-01",
          amountTotal: 7000,
          amountPaid: 0,
          status: "pending",
          parentId: null,
          invoiceNo: "COL-1001",
          hasInvoice: true,
          messageStatus: null,
          sentAt: null,
        }],
      };
    };

    const result = await listBillingWorkspace(TENANT_A, {
      q: "Noor Solutons",
      page: 1,
      pageSize: 15,
      partyType: "company",
      partyName: "Noor Solutions",
      status: "pending",
      overdueOnly: true,
    });

    expect(calls.map((call) => call.fn)).toEqual(["billing_queue_page", "billing_queue_fuzzy_page"]);
    expect(calls[1]?.args).toMatchObject({
      p_tenant_id: TENANT_A,
      p_filters: {
        q: "Noor Solutons",
        page: 1,
        pageSize: 15,
        partyType: "company",
        partyName: "Noor Solutions",
        status: "pending",
        overdueOnly: true,
      },
    });
    expect(result.searchAssist).toEqual({
      originalQuery: "Noor Solutons",
      suggestedQuery: "Noor Solutions",
      matchCount: 2,
    });
    expect(result.total).toBe(2);
    expect(result.summary.outstanding).toBe(7000);
    expect(result.rows.map((row) => row.id)).toEqual(["close-1"]);
    expect(result.rows[0]?.selectable).toBe(false);
  });

  it("does not request fuzzy results when the exact billing query already matched", async () => {
    const calls: string[] = [];
    (db as RpcDb).rpc = async (fn) => {
      calls.push(fn);
      return {
        truncated: false,
        searchCapped: false,
        total: 1,
        summary: { outstanding: 1500, readyCount: 1, overdueCount: 0, blockedCount: 0 },
        parties: [],
        employees: [],
        rows: [{
          id: "exact-1",
          referenceNo: "RCV-exact-1",
          partyType: "company",
          partyName: "Noor Solutions",
          contactPhone: "03001234567",
          doNotMessage: false,
          invoiceDate: "2026-09-01",
          dueDate: "2026-10-01",
          amountTotal: 1500,
          amountPaid: 0,
          status: "pending",
          parentId: null,
          invoiceNo: "COL-1000",
          hasInvoice: true,
          messageStatus: null,
          sentAt: null,
        }],
      };
    };

    const result = await listBillingWorkspace(TENANT_A, { q: "Noor Solutions" });

    expect(calls).toEqual(["billing_queue_page"]);
    expect(result.searchAssist).toBeUndefined();
    expect(result.rows[0]?.selectable).toBe(true);
  });

  it("does not request fuzzy matches for one- or two-character searches", async () => {
    const called: string[] = [];
    (db as RpcDb).rpc = async (fn) => {
      called.push(fn);
      return {
        truncated: false,
        searchCapped: false,
        total: 0,
        summary: { outstanding: 0, readyCount: 0, overdueCount: 0, blockedCount: 0 },
        parties: [],
        employees: [],
        rows: [],
      };
    };

    const result = await listBillingWorkspace(TENANT_A, { q: "ab" });

    expect(called).toEqual(["billing_queue_page"]);
    expect(result.searchAssist).toBeUndefined();
    expect(result.rows).toEqual([]);
  });

  it("keeps the exact no-results state when the fuzzy billing RPC is unavailable", async () => {
    const calls: string[] = [];
    (db as RpcDb).rpc = async (fn) => {
      calls.push(fn);
      if (fn === "billing_queue_fuzzy_page") throw new Error("PGRST202 billing_queue_fuzzy_page schema cache");
      return {
        truncated: false,
        searchCapped: false,
        total: 0,
        summary: { outstanding: 0, readyCount: 0, overdueCount: 0, blockedCount: 0 },
        parties: [],
        employees: [],
        rows: [],
      };
    };

    const result = await listBillingWorkspace(TENANT_A, { q: "Missing party" });

    expect(calls).toEqual(["billing_queue_page", "billing_queue_fuzzy_page"]);
    expect(result.rows).toEqual([]);
    expect(result.searchAssist).toBeUndefined();
  });

  it("loads search-independent queue facets once per short cache window", async () => {
    const includeFacets: boolean[] = [];
    (db as RpcDb).rpc = async (fn, args) => {
      if (fn === "billing_queue_fuzzy_page") {
        return { truncated: false, searchCapped: false, total: 0, suggestion: "", rows: [] };
      }
      const filters = args.p_filters as { includeFacets: boolean };
      includeFacets.push(filters.includeFacets);
      return {
        truncated: false,
        searchCapped: false,
        total: 0,
        summary: { outstanding: 0, readyCount: 0, overdueCount: 0, blockedCount: 0 },
        parties: filters.includeFacets ? ["Noor Solutions"] : [],
        employees: [],
        rows: [],
      };
    };

    await listBillingWorkspace(TENANT_A, { q: "No" });
    const second = await listBillingWorkspace(TENANT_A, { q: "Noo" });

    expect(includeFacets).toEqual([true, false]);
    expect(second.parties).toEqual(["Noor Solutions"]);
  });

  it("uses the scanner when the queue function is not deployed", async () => {
    memory.rows.receivable = [receivable("a")];
    (db as RpcDb).rpc = async () => {
      throw new Error("PGRST202 billing_queue_candidates");
    };
    const viaMissing = await listBillingWorkspace(TENANT_A, {});
    delete (db as RpcDb).rpc;
    clearBillingQueueCache(TENANT_A);
    const direct = await listBillingWorkspace(TENANT_A, {});
    expect(viaMissing.rows.map((row) => row.id)).toEqual(direct.rows.map((row) => row.id));
    expect(viaMissing.summary).toEqual(direct.summary);
  });
});
