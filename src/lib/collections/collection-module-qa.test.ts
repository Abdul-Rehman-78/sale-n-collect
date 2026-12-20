import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_TEMPLATE_LAYOUT } from "@/lib/collections/templates";
import { renderCollectionInvoiceHtml, type CollectionInvoicePrintData } from "@/lib/collections/invoice-html";
import {
  parentSendChoice,
  resolveCollectionDestination,
  taxReturnLabelForMember,
  validateCollectionParent,
} from "@/lib/collections/parent-routing";
import { requirePermission, type ResolvedPermissions } from "@/lib/permissions/require";
import type { PermissionKey } from "@/lib/permissions/catalog";

type Row = Record<string, unknown> & { id: string };

const harness = vi.hoisted(() => {
  const tables: Record<string, Row[]> = {
    receivable: [],
    collectionInvoice: [],
    collectionParent: [],
    collectionTaxReturn: [],
    whatsAppBillingMessage: [],
    whatsAppBillingTemplate: [],
    auditEvent: [],
    receivableStatusHistory: [],
  };
  const uploads: { filename: string; bytes: string }[] = [];
  const requests: { url: string; body: Record<string, unknown> }[] = [];
  const selects: string[] = [];
  let seq = 0;
  const fetchBehavior: {
    status?: number;
    code?: number;
    failDocument?: string;
    timeout?: boolean;
    offline?: boolean;
    dropId?: boolean;
    networkEvery?: number;
  } = {};
  let networkHits = 0;

  function match(row: Row, where?: Record<string, unknown>): boolean {
    if (!where) return true;
    return Object.entries(where).every(([key, expected]) => {
      if (expected && typeof expected === "object" && "in" in expected) {
        return (expected as { in: unknown[] }).in.includes(row[key]);
      }
      if (expected && typeof expected === "object" && "not" in expected) {
        return row[key] !== (expected as { not: unknown }).not;
      }
      return row[key] === expected;
    });
  }

  function order(rows: Row[], orderBy?: Record<string, string>): Row[] {
    if (!orderBy) return rows;
    const [key, direction] = Object.entries(orderBy)[0] ?? [];
    if (!key) return rows;
    return [...rows].sort((left, right) => {
      const compared = String(left[key] ?? "").localeCompare(String(right[key] ?? ""));
      return direction === "desc" ? -compared : compared;
    });
  }

  function tableApi(name: string, unique?: (row: Row) => string) {
    return {
      findFirst: async (args?: { where?: Record<string, unknown>; select?: string }) => {
        if (args?.select) selects.push(`${name}:${args.select}`);
        return tables[name].find((row) => match(row, args?.where)) ?? null;
      },
      findMany: async (args?: { where?: Record<string, unknown>; select?: string; orderBy?: Record<string, string>; take?: number; range?: { from: number; to: number } }) => {
        if (args?.select) selects.push(`${name}:${args.select}`);
        let rows = order(tables[name].filter((row) => match(row, args?.where)), args?.orderBy);
        if (args?.range) rows = rows.slice(args.range.from, args.range.to + 1);
        if (args?.take) rows = rows.slice(0, args.take);
        return rows;
      },
      create: async ({ data }: { data: Row }) => {
        const row = { ...data, id: data.id ?? `${name}-${++seq}` };
        if (unique) {
          const key = unique(row);
          if (tables[name].some((existing) => unique(existing) === key)) {
            throw new Error("duplicate key value violates unique constraint 23505");
          }
        }
        tables[name].push(row);
        return row;
      },
      updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
        const hits = tables[name].filter((item) => match(item, where));
        hits.forEach((row) => Object.assign(row, data));
        return { count: hits.length };
      },
      update: async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
        const row = tables[name].find((item) => match(item, where));
        if (!row) throw new Error("row was not found");
        Object.assign(row, data);
        return row;
      },
      updateManyReturning: async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
        const hits = tables[name].filter((item) => match(item, where));
        hits.forEach((row) => Object.assign(row, data));
        return hits;
      },
      deleteMany: async ({ where }: { where?: Record<string, unknown> }) => {
        const before = tables[name].length;
        tables[name] = tables[name].filter((row) => !match(row, where));
        return { count: before - tables[name].length };
      },
      count: async ({ where }: { where?: Record<string, unknown> }) => tables[name].filter((row) => match(row, where)).length,
    };
  }

  return { tables, uploads, requests, selects, fetchBehavior, match, tableApi, uniqueMessage: (row: Row) => `${row.tenantId}|${row.receivableId}|${row.cycleKey}`, reset() {
    for (const key of Object.keys(tables)) tables[key] = [];
    uploads.length = 0;
    requests.length = 0;
    selects.length = 0;
    seq = 0;
    networkHits = 0;
    Object.keys(fetchBehavior).forEach((key) => { delete fetchBehavior[key as keyof typeof fetchBehavior]; });
  }, async fetchImpl(url: string, init?: RequestInit) {
    networkHits += 1;
    if (fetchBehavior.timeout) throw Object.assign(new Error("timed out"), { name: "TimeoutError" });
    if (fetchBehavior.offline) throw new Error("network down");
    const body = init?.body ? JSON.parse(String(init.body)) as Record<string, unknown> : {};
    requests.push({ url: String(url), body });
    const documentNumber = documentParam(body, "document_number");
    const failThis = fetchBehavior.failDocument && documentNumber === fetchBehavior.failDocument;
    const failNetwork = fetchBehavior.networkEvery && networkHits % fetchBehavior.networkEvery === 0;
    if (failThis || failNetwork || (fetchBehavior.status && fetchBehavior.status >= 400 && !fetchBehavior.failDocument)) {
      return new Response(JSON.stringify({ error: { message: "rejected", code: fetchBehavior.code ?? fetchBehavior.status } }), {
        status: fetchBehavior.status ?? 400,
      });
    }
    if (fetchBehavior.dropId) return new Response(JSON.stringify({ messages: [{}] }), { status: 200 });
    return new Response(JSON.stringify({ messages: [{ id: `wamid.${requests.length}` }] }), { status: 200 });
  } };
});

function documentParam(body: Record<string, unknown>, name: string): string {
  const template = body.template as { components?: Array<{ parameters?: Array<{ parameter_name?: string; text?: string }> }> } | undefined;
  const parameters = template?.components?.[1]?.parameters ?? [];
  return parameters.find((parameter) => parameter.parameter_name === name)?.text ?? "";
}

vi.mock("@/lib/db", () => ({
  db: {
    receivable: harness.tableApi("receivable"),
    collectionInvoice: harness.tableApi("collectionInvoice"),
    collectionParent: harness.tableApi("collectionParent"),
    collectionTaxReturn: harness.tableApi("collectionTaxReturn", (row) => `${row.tenantId}|${row.receivableId}`),
    whatsAppBillingMessage: harness.tableApi("whatsAppBillingMessage", harness.uniqueMessage),
    whatsAppBillingTemplate: harness.tableApi("whatsAppBillingTemplate"),
    auditEvent: harness.tableApi("auditEvent"),
    receivableStatusHistory: harness.tableApi("receivableStatusHistory"),
  },
}));

vi.mock("@/lib/company-context", () => ({
  resolveCompanyForTenant: async () => ({ name: "Amekit Sales and Collect Firm" }),
}));

vi.mock("@/lib/whatsapp/company-connection", () => ({
  resolveCompanyWhatsAppSendingAccount: async () => ({
    status: "ready",
    source: "own",
    accessToken: "company-token",
    phoneNumberId: "999",
    wabaId: "888",
    tenantId: "tenant-a",
  }),
}));

vi.mock("@/lib/whatsapp/meta-message-templates", () => ({
  getMetaTemplateApproval: async () => ({ state: "approved" }),
  getMetaTemplateApprovalForWaba: async () => ({ state: "approved" }),
  getMetaMessageTemplateDefinition: async () => null,
  getMetaMessageTemplateDefinitionForWaba: async () => null,
}));

vi.mock("@/lib/whatsapp/upload-media", () => ({
  uploadWhatsAppDocument: async (bytes: Buffer, options: { filename?: string }) => {
    harness.uploads.push({ filename: options.filename ?? "", bytes: Buffer.from(bytes).toString("utf8") });
    return { ok: true, mediaId: `media-${harness.uploads.length}` };
  },
}));

vi.mock("@/lib/collections/whatsapp-billing/document-pdf", () => ({
  loadBillingDocumentPdf: async (args: { documentNumber: string; partyName: string }) => {
    if (args.documentNumber.endsWith("-missing")) return { ok: false, error: "Invoice PDF is missing." };
    return {
      ok: true,
      filename: `${args.documentNumber}.pdf`,
      content: Buffer.from(`%PDF-1.4 ${args.documentNumber} ${args.partyName}`),
      documentLabel: "Payment request",
    };
  },
}));

import { applyBillingStatusUpdate, clearPendingBillingReceipts, previewBillingBody, sendBillingReminder } from "@/lib/collections/whatsapp-billing/service";
import { deleteCollectionParent, listCollectionParentMembers, loadCollectionTaxReturnMeta, saveCollectionParent, saveCollectionTaxReturn, setCollectionParentMembers } from "@/actions/collection-parents";

const session = vi.hoisted(() => ({
  current: {
    user: { id: "admin-1", role: "admin", tenantId: "tenant-a" },
    permissions: { keys: new Set(["collections.receivables.view", "collections.manage", "collections.whatsapp.send"]), isSuperadminBypass: false },
  },
}));

vi.mock("@/lib/tenant-scope", async () => {
  const actual = await vi.importActual<typeof import("@/lib/tenant-scope")>("@/lib/tenant-scope");
  return { ...actual, requireTenantId: async () => "tenant-a" };
});

vi.mock("@/lib/permissions/session-guard", () => ({
  requireSessionPermissions: async () => session.current,
  guardPermission: (key: string, permissions: { keys: Set<string>; isSuperadminBypass: boolean }) => {
    if (!permissions.isSuperadminBypass && !permissions.keys.has(key)) {
      const error = new Error("You do not have access to this action.");
      error.name = "PermissionDeniedError";
      throw error;
    }
  },
}));

vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

const JADEED = { id: "comp-001", name: "Jadeed X", phone: "+923001110001", centralized: true };
const ALPHA = { id: "comp-002", name: "Alpha Traders", phone: "+923001110002", centralized: false };
const FAMILY = { id: "fam-001", name: "Ahmed Family", phone: "+923001110003", centralized: true };

function parent(row: { id: string; name: string; phone: string; centralized: boolean }, tenantId = "tenant-a") {
  harness.tables.collectionParent.push({
    id: row.id,
    tenantId,
    name: row.name,
    entityType: row.id.startsWith("fam") ? "family" : "company",
    whatsappPhone: row.phone,
    centralizedDelivery: row.centralized,
  });
}

function member(input: {
  id: string;
  name: string;
  phone: string;
  amount: number;
  invoiceNo: string;
  parentId?: string | null;
  tenantId?: string;
  status?: string;
  invoiceStatus?: string;
  doNotMessage?: boolean;
  amountPaid?: number;
  taxPdf?: string;
}) {
  const tenantId = input.tenantId ?? "tenant-a";
  harness.tables.receivable.push({
    id: input.id,
    tenantId,
    referenceNo: input.id,
    partyName: input.name,
    contactPhone: input.phone,
    amountTotal: input.amount,
    amountPaid: input.amountPaid ?? 0,
    status: input.status ?? "invoiced",
    deletedAt: null,
    doNotMessage: input.doNotMessage ?? false,
    parentId: input.parentId ?? null,
    invoiceDate: "2026-10-01",
    dueDate: "2026-10-31",
  });
  harness.tables.collectionInvoice.push({
    id: `invoice-${input.id}`,
    tenantId,
    receivableId: input.id,
    invoiceNo: input.invoiceNo,
    status: input.invoiceStatus ?? "final",
    mergedIntoId: null,
    createdAt: "2026-10-02T00:00:00.000Z",
  });
  if (input.taxPdf) {
    harness.tables.collectionTaxReturn.push({
      id: `tax-${input.id}`,
      tenantId,
      receivableId: input.id,
      fileName: `${input.id}-tax-return.pdf`,
      fileData: Buffer.from(input.taxPdf).toString("base64"),
    });
  }
}

function messagesFor(receivableId: string) {
  return harness.tables.whatsAppBillingMessage.filter((row) => row.receivableId === receivableId);
}

function providerMessages() {
  return harness.requests.filter((request) => request.url.includes("/messages"));
}

async function send(receivableId: string, extra: Record<string, unknown> = {}) {
  return sendBillingReminder({
    tenantId: "tenant-a",
    receivableId,
    templateId: "tpl-friendly",
    cycleKey: `manual:${receivableId}`,
    trigger: "manual",
    triggeredBy: "Abdullah",
    createdBy: "admin-1",
    ...extra,
  });
}

beforeEach(() => {
  harness.reset();
  clearPendingBillingReceipts();
  vi.stubGlobal("fetch", harness.fetchImpl);
  session.current.permissions.keys = new Set(["collections.receivables.view", "collections.manage", "collections.whatsapp.send"]);
  harness.tables.whatsAppBillingTemplate.push({
    id: "tpl-friendly",
    tenantId: "tenant-a",
    name: "Friendly reminder",
    metaTemplateName: "erp_party_document",
  });
  parent(JADEED);
  parent(ALPHA);
  parent(FAMILY);
  member({ id: "m-001", name: "Bilal", phone: "03001110011", amount: 15000, invoiceNo: "INV-001", parentId: JADEED.id });
  member({ id: "m-002", name: "Moiz", phone: "03001110012", amount: 20000, invoiceNo: "INV-002", parentId: JADEED.id });
  member({ id: "m-003", name: "Dawood", phone: "03001110013", amount: 25000, invoiceNo: "INV-003", parentId: JADEED.id });
  member({ id: "m-004", name: "Ibrahim", phone: "03001110014", amount: 30000, invoiceNo: "INV-004", parentId: JADEED.id });
  member({ id: "m-005", name: "Hamza", phone: "03001110015", amount: 12000, invoiceNo: "INV-005", parentId: ALPHA.id });
  member({ id: "m-006", name: "Sara", phone: "03001110021", amount: 8000, invoiceNo: "INV-006", parentId: FAMILY.id });
  member({ id: "m-007", name: "Ali", phone: "03001110022", amount: 9000, invoiceNo: "INV-007", parentId: FAMILY.id });
  member({ id: "m-008", name: "Ahmed", phone: "03001110023", amount: 10000, invoiceNo: "INV-008", parentId: FAMILY.id });
  member({ id: "m-009", name: "Independent", phone: "03001110099", amount: 7000, invoiceNo: "INV-009" });
});

describe("collection module QA", () => {
  it("TC-001 TC-015 persists a parent with a normalized official number", async () => {
    const created = await saveCollectionParent({
      name: "  Jadeed   X  ",
      entityType: "company",
      whatsappPhone: "03001110001",
      centralizedDelivery: true,
    });
    expect(created).toMatchObject({ ok: true });
    const row = harness.tables.collectionParent.find((item) => item.name === "Jadeed X" && item.id !== JADEED.id);
    expect(row).toMatchObject({ entityType: "company", whatsappPhone: "+923001110001", centralizedDelivery: true });
    expect(validateCollectionParent({ name: "Ahmed Family", entityType: "family", whatsappPhone: "+966501234567", centralizedDelivery: true })).toMatchObject({
      ok: true,
      value: { whatsappPhone: "+966501234567", entityType: "family" },
    });
  });

  it("TC-002 TC-007 TC-021 keeps four members financially separate, including duplicate names", () => {
    member({ id: "m-010", name: "Bilal", phone: "03001110016", amount: 1111, invoiceNo: "INV-010", parentId: JADEED.id });
    const linked = harness.tables.receivable.filter((row) => row.parentId === JADEED.id);
    expect(new Set(linked.map((row) => row.id)).size).toBe(5);
    expect(linked.find((row) => row.id === "m-001")).toMatchObject({ amountTotal: 15000 });
    expect(linked.find((row) => row.id === "m-010")).toMatchObject({ amountTotal: 1111 });
    expect(linked.find((row) => row.id === "m-002")?.amountTotal).not.toBe(linked.find((row) => row.id === "m-001")?.amountTotal);
  });

  it("TC-003 TC-005 TC-006 linking, unlinking, and transfer keep amounts and invoices", async () => {
    const bilal = harness.tables.receivable.find((row) => row.id === "m-001")!;
    const before = { amountTotal: bilal.amountTotal, amountPaid: bilal.amountPaid, invoice: "INV-001" };
    bilal.parentId = ALPHA.id;
    expect(harness.tables.collectionInvoice.find((row) => row.receivableId === "m-001")?.invoiceNo).toBe(before.invoice);
    expect(bilal.amountTotal).toBe(before.amountTotal);
    const transferred = await send("m-001", { trigger: "automation", destination: undefined, cycleKey: "auto:m-001" });
    expect(transferred.status).toBe("sent");
    expect(providerMessages().at(-1)?.body.to).toBe("923001110011");
    bilal.parentId = null;
    const unlinked = await send("m-001", { trigger: "automation", cycleKey: "auto:m-001-open" });
    expect(unlinked.status).toBe("sent");
    expect(messagesFor("m-001").at(-1)).toMatchObject({ phone: "+923001110011", parentId: "" });
    expect(bilal.amountTotal).toBe(15000);
    expect(bilal.amountPaid).toBe(0);
  });

  it("TC-004 TC-018 a later dispatch uses the new number and the first log stays", async () => {
    expect((await send("m-001", { destination: "parent", expectedParentId: JADEED.id })).status).toBe("sent");
    const jadeed = harness.tables.collectionParent.find((row) => row.id === JADEED.id)!;
    jadeed.whatsappPhone = "+923009990099";
    expect((await send("m-002", { destination: "parent", expectedParentId: JADEED.id })).status).toBe("sent");
    expect(messagesFor("m-001")[0]?.phone).toBe("+923001110001");
    expect(messagesFor("m-002")[0]?.phone).toBe("+923009990099");
    expect(providerMessages().map((request) => request.body.to)).toEqual(["923001110001", "923009990099"]);
  });

  it("links, transfers, and unlinks members from a saved parent without changing amounts", async () => {
    const before = harness.tables.receivable.map((row) => ({
      id: row.id,
      amountTotal: row.amountTotal,
      amountPaid: row.amountPaid,
    }));
    const linked = await setCollectionParentMembers(JADEED.id, ["m-001", "m-009", "m-005"]);
    expect(linked).toEqual({ ok: true });
    expect(harness.tables.receivable.find((row) => row.id === "m-001")?.parentId).toBe(JADEED.id);
    expect(harness.tables.receivable.find((row) => row.id === "m-009")?.parentId).toBe(JADEED.id);
    expect(harness.tables.receivable.find((row) => row.id === "m-005")?.parentId).toBe(JADEED.id);
    expect(harness.tables.receivable.find((row) => row.id === "m-002")?.parentId).toBeNull();
    expect(harness.tables.receivable.find((row) => row.id === "m-006")?.parentId).toBe(FAMILY.id);
    for (const row of harness.tables.receivable) {
      const snapshot = before.find((item) => item.id === row.id);
      expect(row.amountTotal).toBe(snapshot?.amountTotal);
      expect(row.amountPaid).toBe(snapshot?.amountPaid);
    }
    const cleared = await setCollectionParentMembers(JADEED.id, []);
    expect(cleared).toEqual({ ok: true });
    expect(harness.tables.receivable.filter((row) => row.parentId === JADEED.id)).toHaveLength(0);
    const foreign = await setCollectionParentMembers(JADEED.id, ["foreign-member"]);
    expect(foreign).toEqual({ ok: false, message: "A receivable was not found." });
    expect(harness.tables.receivable.find((row) => row.id === "foreign-member")).toBeUndefined();
    const listed = await listCollectionParentMembers();
    expect(listed.find((row) => row.id === "m-006")).toMatchObject({ parentId: FAMILY.id, partyName: "Sara" });
    expect(listed.some((row) => row.id === "m-009")).toBe(false);
  });

  it("TC-008 refuses to delete a parent that still has members", async () => {
    const removed = await deleteCollectionParent(JADEED.id);
    expect(removed).toEqual({ ok: false, message: "Unlink members before deleting this parent." });
    expect(harness.tables.collectionParent.some((row) => row.id === JADEED.id)).toBe(true);
    expect(harness.tables.receivable.filter((row) => row.parentId === JADEED.id)).toHaveLength(4);
  });

  it("TC-009 TC-010 TC-011 TC-012 TC-039 TC-040 route unattended sends without mixing recipients", async () => {
    for (const id of ["m-001", "m-002", "m-003", "m-004", "m-005", "m-006", "m-007", "m-008", "m-009"]) {
      const result = await send(id, { trigger: "automation", cycleKey: `auto:${id}` });
      expect(result.status).toBe("sent");
    }
    const sent = providerMessages();
    expect(sent).toHaveLength(9);
    expect(sent.slice(0, 4).map((request) => request.body.to)).toEqual(["923001110001", "923001110001", "923001110001", "923001110001"]);
    expect(sent[4]?.body.to).toBe("923001110015");
    expect(sent.slice(5, 8).map((request) => request.body.to)).toEqual(["923001110003", "923001110003", "923001110003"]);
    expect(sent[8]?.body.to).toBe("923001110099");
    expect(new Set(sent.slice(0, 4).map((request) => documentParam(request.body, "document_number"))).size).toBe(4);
    expect(sent.slice(0, 4).map((request) => documentParam(request.body, "total_amount"))).toEqual(["Rs 15,000", "Rs 20,000", "Rs 25,000", "Rs 30,000"]);
    expect(harness.tables.receivable.find((row) => row.id === "m-001")).toMatchObject({ amountTotal: 15000, amountPaid: 0 });
  });

  it("TC-013 TC-014 blocks a blank or invalid centralized number and does not call the provider", async () => {
    expect(validateCollectionParent({ name: "No Number", entityType: "company", whatsappPhone: "", centralizedDelivery: true })).toEqual({
      ok: false,
      message: "Enter the official WhatsApp number before turning on centralized delivery.",
    });
    expect(validateCollectionParent({ name: "Bad", entityType: "company", whatsappPhone: "abc123", centralizedDelivery: false })).toEqual({
      ok: false,
      message: "Enter a valid mobile number.",
    });
    const jadeed = harness.tables.collectionParent.find((row) => row.id === JADEED.id)!;
    jadeed.whatsappPhone = "";
    const missing = await send("m-001", { trigger: "automation", cycleKey: "auto:missing" });
    jadeed.whatsappPhone = "abc123";
    const invalid = await send("m-002", { trigger: "automation", cycleKey: "auto:invalid" });
    expect(missing).toEqual({ status: "skipped", error: "Parent WhatsApp number is missing." });
    expect(invalid).toEqual({ status: "skipped", error: "Parent WhatsApp number is not a valid mobile." });
    expect(providerMessages()).toHaveLength(0);
    expect(harness.tables.whatsAppBillingMessage).toHaveLength(0);
  });

  it("TC-016 TC-017 manual member and parent choices match the provider and do not stick", async () => {
    const preview = await previewBillingBody("tenant-a", "m-002", "tpl-friendly", undefined, "parent", JADEED.id);
    expect(preview.body).toContain("Jadeed X");
    expect(preview.body).toContain("Invoice for Moiz");
    expect(preview.body).toContain("INV-002");
    expect((await send("m-002", { destination: "parent", expectedParentId: JADEED.id })).status).toBe("sent");
    expect(providerMessages()[0]?.body.to).toBe("923001110001");
    expect(documentParam(providerMessages()[0].body, "party_name")).toBe("Jadeed X");
    expect((await send("m-002", { destination: "member", cycleKey: "manual:m-002-own" })).status).toBe("sent");
    expect(providerMessages()[1]?.body.to).toBe("923001110012");
    expect(documentParam(providerMessages()[1].body, "party_name")).toBe("Moiz");
    const jadeed = harness.tables.collectionParent.find((row) => row.id === JADEED.id)!;
    expect(jadeed.centralizedDelivery).toBe(true);
    expect(jadeed.whatsappPhone).toBe(JADEED.phone);
  });

  it("TC-019 TC-041 a mixed manual selection cannot use one parent, while unattended sends stay separated", async () => {
    parent({ id: "comp-003", name: "Beta Co", phone: "+923001110004", centralized: true });
    member({ id: "m-011", name: "Hina", phone: "03001110031", amount: 4000, invoiceNo: "INV-011", parentId: "comp-003" });
    const choice = parentSendChoice([
      { parentId: JADEED.id, parentName: JADEED.name, parentPhoneOk: true },
      { parentId: "comp-003", parentName: "Beta Co", parentPhoneOk: true },
    ]);
    expect(choice).toEqual({ ok: false, reason: "Parent number is unavailable because these invoices belong to different parents." });
    expect((await send("m-001", { destination: "parent", expectedParentId: JADEED.id, trigger: "automation", cycleKey: "auto:j" })).status).toBe("sent");
    expect((await send("m-011", { destination: "parent", expectedParentId: "comp-003", trigger: "automation", cycleKey: "auto:b" })).status).toBe("sent");
    expect(providerMessages().map((request) => request.body.to)).toEqual(["923001110001", "923001110004"]);
  });

  it("TC-020 TC-060 revalidates the destination before the provider call", async () => {
    const db = await import("@/lib/db");
    const original = db.db.collectionParent.findFirst;
    let reads = 0;
    db.db.collectionParent.findFirst = async (args) => {
      reads += 1;
      if (reads === 2) {
        const row = harness.tables.collectionParent.find((item) => item.id === JADEED.id);
        if (row) row.whatsappPhone = "+923008880088";
      }
      return original(args);
    };
    try {
      const result = await send("m-001", { trigger: "automation", cycleKey: "auto:race" });
      expect(result.status).toBe("sent");
      expect(providerMessages()[0]?.body.to).toBe("923008880088");
      expect(messagesFor("m-001")[0]?.phone).toBe("+923008880088");
    } finally {
      db.db.collectionParent.findFirst = original;
    }
  });

  it("TC-022 TC-024 TC-030 TC-033 invoice HTML and tax-return files stay with their member", async () => {
    const layout = { ...DEFAULT_TEMPLATE_LAYOUT, showBankDetails: false, terms: "", headerText: "", footerText: "" };
    const print = (name: string, invoiceNo: string, total: number): CollectionInvoicePrintData => ({
      invoiceNo, templateId: "standard", type: "standard", issueDate: "2026-10-01", dueDate: "2026-10-31",
      partyName: name, contactName: name, subtotal: total, tax: 0, total, version: 1, status: "final",
      lines: [{ description: `${name} service`, qty: 1, rate: total, amount: total }],
      company: { name: "Amekit Sales and Collect Firm", address: "Lahore", phone: "", secondaryPhone: "", logoUrl: "" },
      layout, flyer: null,
    });
    const bilalHtml = renderCollectionInvoiceHtml(print("Bilal", "INV-001", 15000));
    const moizHtml = renderCollectionInvoiceHtml(print("Moiz", "INV-002", 20000));
    expect(bilalHtml).toContain("Bilal");
    expect(bilalHtml).toContain("INV-001");
    expect(bilalHtml).toContain("15,000");
    expect(bilalHtml).not.toContain("INV-002");
    expect(moizHtml).toContain("Moiz");
    expect(moizHtml).not.toContain("INV-001");

    for (const [id, marker] of [["m-001", "TAX-BILAL"], ["m-002", "TAX-MOIZ"], ["m-003", "TAX-DAWOOD"], ["m-004", "TAX-IBRAHIM"]] as const) {
      harness.tables.collectionTaxReturn.push({
        id: `tax-${id}`, tenantId: "tenant-a", receivableId: id, fileName: `${id}.pdf`, fileData: Buffer.from(`%PDF-1.4 ${marker}`).toString("base64"),
      });
    }
    harness.tables.whatsAppBillingTemplate[0]!.name = "First Notice";
    for (const id of ["m-001", "m-002", "m-003", "m-004"]) {
      expect((await send(id, { destination: "parent", expectedParentId: JADEED.id })).status).toBe("sent");
    }
    const pairs = ["m-001", "m-002", "m-003", "m-004"].map((id) => messagesFor(id).map((row) => row.documentKind));
    expect(pairs).toEqual([["invoice", "tax_return"], ["invoice", "tax_return"], ["invoice", "tax_return"], ["invoice", "tax_return"]]);
    const bodies = providerMessages();
    expect(bodies.filter((_, index) => index % 2 === 0).map((request) => request.body.template)).toEqual([
      expect.objectContaining({ name: "erp_party_document_first_notice" }),
      expect.objectContaining({ name: "erp_party_document_first_notice" }),
      expect.objectContaining({ name: "erp_party_document_first_notice" }),
      expect.objectContaining({ name: "erp_party_document_first_notice" }),
    ]);
    expect(bodies.filter((_, index) => index % 2 === 1).every((request) => (request.body.template as { name: string }).name === "erp_party_document")).toBe(true);
    expect(bodies.filter((_, index) => index % 2 === 1).map((request) => documentParam(request.body, "notice_type"))).toEqual(["Document notice", "Document notice", "Document notice", "Document notice"]);
    expect(harness.uploads.filter((file) => file.bytes.includes("TAX-"))).toEqual([
      expect.objectContaining({ bytes: "%PDF-1.4 TAX-BILAL" }),
      expect.objectContaining({ bytes: "%PDF-1.4 TAX-MOIZ" }),
      expect.objectContaining({ bytes: "%PDF-1.4 TAX-DAWOOD" }),
      expect.objectContaining({ bytes: "%PDF-1.4 TAX-IBRAHIM" }),
    ]);
  });

  it("TC-025 TC-026 TC-027 a missing invoice PDF, draft, or void does not reach the provider", async () => {
    member({ id: "m-draft", name: "Draft", phone: "03001110041", amount: 1000, invoiceNo: "INV-D", parentId: JADEED.id, invoiceStatus: "draft" });
    member({ id: "m-void", name: "Void", phone: "03001110042", amount: 1000, invoiceNo: "INV-V", parentId: JADEED.id, invoiceStatus: "void" });
    member({ id: "m-gap", name: "Gap", phone: "03001110043", amount: 1000, invoiceNo: "INV-G-missing", parentId: JADEED.id });
    expect(await send("m-draft", { trigger: "automation", cycleKey: "auto:draft" })).toMatchObject({ status: "skipped" });
    expect(await send("m-void", { trigger: "automation", cycleKey: "auto:void" })).toMatchObject({ status: "skipped" });
    expect(await send("m-gap", { trigger: "automation", cycleKey: "auto:gap" })).toMatchObject({ status: "failed", error: "Invoice PDF is missing." });
    expect(providerMessages()).toHaveLength(0);
    expect((await send("m-002", { destination: "member", cycleKey: "manual:still-ok" })).status).toBe("sent");
    expect(providerMessages()).toHaveLength(1);
  });

  it("TC-028 TC-029 sending uses the current PDF and does not change amounts", async () => {
    const before = { ...harness.tables.receivable.find((row) => row.id === "m-001") };
    expect((await send("m-001", { destination: "parent", expectedParentId: JADEED.id })).status).toBe("sent");
    const after = harness.tables.receivable.find((row) => row.id === "m-001")!;
    expect(after.amountTotal).toBe(before.amountTotal);
    expect(after.amountPaid).toBe(before.amountPaid);
    expect(after.status).toBe("sent");
    expect(harness.uploads[0]?.bytes).toContain("INV-001");
    expect(harness.uploads[0]?.bytes).toContain("Bilal");
  });

  it("TC-031 TC-032 TC-034 TC-035 TC-038 one parent send identifies only that member", async () => {
    harness.tables.receivable.find((row) => row.id === "m-002")!.partyName = "علی / Ali — Khan";
    const result = await send("m-002", { destination: "parent", expectedParentId: JADEED.id });
    expect(result).toEqual({ status: "sent" });
    const body = providerMessages()[0].body;
    expect(body.to).toBe("923001110001");
    expect(documentParam(body, "party_name")).toBe("Jadeed X");
    expect(documentParam(body, "document_label")).toBe("Invoice for علی / Ali — Khan");
    expect(documentParam(body, "document_number")).toBe("INV-002");
    expect(documentParam(body, "total_amount")).toBe("Rs 20,000");
    expect(documentParam(body, "company_name")).toBe("Amekit Sales and Collect Firm");
    expect(JSON.stringify(body)).not.toContain("INV-001");
    expect(JSON.stringify(body)).not.toContain("company-token");
    const log = messagesFor("m-002")[0];
    expect(log).toMatchObject({
      invoiceNo: "INV-002",
      partyName: "علی / Ali — Khan",
      parentId: JADEED.id,
      parentName: "Jadeed X",
      phone: "+923001110001",
      documentKind: "invoice",
      status: "sent",
      providerMessageId: "wamid.1",
      triggeredBy: "Manual · Abdullah",
      createdBy: "admin-1",
    });
    expect(harness.tables.auditEvent[0]).toMatchObject({ entityId: "m-002", action: "send" });
  });

  it("TC-036 TC-044 a second click does not create another provider request", async () => {
    const input = { destination: "parent" as const, expectedParentId: JADEED.id, cycleKey: "manual:once" };
    expect((await send("m-004", input)).status).toBe("sent");
    expect(await send("m-004", input)).toEqual({ status: "skipped", error: "Already reminded in this cycle." });
    const raced = await Promise.all([
      send("m-003", { destination: "parent", expectedParentId: JADEED.id, cycleKey: "manual:race-dup" }),
      send("m-003", { destination: "parent", expectedParentId: JADEED.id, cycleKey: "manual:race-dup" }),
    ]);
    expect(raced.filter((result) => result.status === "sent")).toHaveLength(1);
    expect(providerMessages().filter((request) => documentParam(request.body, "document_number") === "INV-003")).toHaveLength(1);
    expect(providerMessages().filter((request) => documentParam(request.body, "document_number") === "INV-004")).toHaveLength(1);
  });

  it("TC-037 delivery events advance status and do not change the balance", async () => {
    expect((await send("m-004", { destination: "parent", expectedParentId: JADEED.id })).status).toBe("sent");
    const row = messagesFor("m-004")[0]!;
    await applyBillingStatusUpdate({ providerMessageId: String(row.providerMessageId), status: "delivered", at: "2026-10-30T01:00:00.000Z" });
    expect(row.status).toBe("delivered");
    await applyBillingStatusUpdate({ providerMessageId: String(row.providerMessageId), status: "delivered", at: "2026-10-30T01:00:00.000Z" });
    await applyBillingStatusUpdate({ providerMessageId: String(row.providerMessageId), status: "sent", at: "2026-10-30T00:00:00.000Z" });
    expect(row.status).toBe("delivered");
    expect(harness.tables.receivable.find((item) => item.id === "m-004")).toMatchObject({ amountTotal: 30000, amountPaid: 0 });
  });

  it("TC-042 three invoices for one member stay separate", async () => {
    member({ id: "m-001b", name: "Bilal", phone: "03001110011", amount: 18000, invoiceNo: "INV-001B", parentId: JADEED.id });
    member({ id: "m-001c", name: "Bilal", phone: "03001110011", amount: 22000, invoiceNo: "INV-001C", parentId: JADEED.id });
    for (const id of ["m-001", "m-001b", "m-001c"]) {
      expect((await send(id, { destination: "parent", expectedParentId: JADEED.id })).status).toBe("sent");
    }
    const bodies = providerMessages();
    expect(bodies.map((request) => request.body.to)).toEqual(["923001110001", "923001110001", "923001110001"]);
    expect(bodies.map((request) => documentParam(request.body, "document_number"))).toEqual(["INV-001", "INV-001B", "INV-001C"]);
    expect(bodies.map((request) => documentParam(request.body, "total_amount"))).toEqual(["Rs 15,000", "Rs 18,000", "Rs 22,000"]);
  });

  it("TC-043 TC-045 one rejected invoice does not fail the others", async () => {
    harness.fetchBehavior.failDocument = "INV-003";
    harness.fetchBehavior.code = 100;
    harness.fetchBehavior.status = 400;
    const results = [];
    for (const id of ["m-001", "m-002", "m-003", "m-004"]) results.push(await send(id, { destination: "parent", expectedParentId: JADEED.id }));
    expect(results.map((result) => result.status)).toEqual(["sent", "sent", "failed", "sent"]);
    expect(messagesFor("m-003")[0]?.status).toBe("failed");
    expect(messagesFor("m-001")[0]?.status).toBe("sent");
    expect(messagesFor("m-002")[0]?.status).toBe("sent");
    expect(messagesFor("m-004")[0]?.status).toBe("sent");
    member({ id: "m-bad", name: "Opt Out", phone: "03001110044", amount: 500, invoiceNo: "INV-BAD", parentId: JADEED.id, doNotMessage: true, taxPdf: "%PDF-1.4 SECRET" });
    expect(await send("m-bad", { destination: "parent", expectedParentId: JADEED.id, cycleKey: "manual:opt" })).toEqual({ status: "skipped", error: "This party opted out." });
    expect(messagesFor("m-bad")).toHaveLength(0);
    expect(providerMessages().some((request) => documentParam(request.body, "document_number") === "INV-BAD")).toBe(false);
  });

  it("TC-046 one hundred invoices each send once to the right parent", async () => {
    const ids: string[] = [];
    for (let index = 0; index < 100; index += 1) {
      const id = `bulk-${index}`;
      ids.push(id);
      const parentId = index % 2 === 0 ? JADEED.id : FAMILY.id;
      member({ id, name: `Member ${index}`, phone: `0300${String(2000000 + index).slice(0, 7)}`, amount: 1000 + index, invoiceNo: `BULK-${index}`, parentId });
    }
    for (const id of ids) expect((await send(id, { trigger: "automation", cycleKey: `auto:${id}` })).status).toBe("sent");
    const bulk = providerMessages();
    expect(bulk).toHaveLength(100);
    expect(new Set(bulk.map((request) => documentParam(request.body, "document_number"))).size).toBe(100);
    expect(bulk.filter((request) => request.body.to === "923001110001")).toHaveLength(50);
    expect(bulk.filter((request) => request.body.to === "923001110003")).toHaveLength(50);
  }, 30000);

  it("TC-049 TC-050 TC-051 TC-052 TC-054 provider failures do not report a confirmed send", async () => {
    harness.fetchBehavior.offline = true;
    const offline = await send("m-001", { destination: "member", cycleKey: "manual:offline" });
    expect(offline.status).toBe("failed");
    expect(messagesFor("m-001")[0]?.status).toBe("failed");
    expect(messagesFor("m-001")[0]?.providerMessageId).toBe("");

    harness.fetchBehavior.offline = false;
    harness.fetchBehavior.timeout = true;
    const timedOut = await send("m-002", { destination: "member", cycleKey: "manual:timeout" });
    expect(timedOut.status).toBe("failed");
    expect(String(timedOut.error)).toMatch(/did not confirm/i);
    expect(messagesFor("m-002")[0]?.status).toBe("failed");
    expect(providerMessages()).toHaveLength(0);

    harness.fetchBehavior.timeout = false;
    harness.fetchBehavior.dropId = true;
    const lost = await send("m-005", { destination: "member", cycleKey: "manual:lost" });
    expect(lost.status).toBe("failed");
    expect(messagesFor("m-005").some((row) => row.status === "sent")).toBe(false);

    harness.fetchBehavior.dropId = false;
    harness.fetchBehavior.status = 400;
    harness.fetchBehavior.code = 100;
    const rejected = await send("m-009", { cycleKey: "manual:rejected" });
    expect(rejected.status).toBe("failed");
    expect(messagesFor("m-009")[0]?.status).toBe("failed");
    expect(providerMessages().filter((request) => documentParam(request.body, "document_number") === "INV-009")).toHaveLength(1);

    harness.fetchBehavior.status = 429;
    harness.fetchBehavior.code = 130429;
    const before = providerMessages().length;
    const limited = await send("m-006", { destination: "member", cycleKey: "manual:rate" });
    expect(limited.status).toBe("failed");
    expect(messagesFor("m-006")[0]?.status).toBe("failed");
    expect(providerMessages().length - before).toBe(3);
  }, 20000);

  it("TC-053 a retryable provider error can recover on a later attempt", async () => {
    let hits = 0;
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      hits += 1;
      if (hits < 3) return new Response(JSON.stringify({ error: { code: 131000 } }), { status: 500 });
      return harness.fetchImpl(String(url), init);
    });
    const result = await send("m-009", { cycleKey: "manual:retry" });
    expect(result.status).toBe("sent");
    expect(messagesFor("m-009")[0]?.status).toBe("sent");
    expect(hits).toBeGreaterThanOrEqual(3);
  }, 20000);

  it("TC-055 TC-056 TC-057 webhook updates are idempotent and do not cross messages", async () => {
    expect((await send("m-001", { destination: "member", cycleKey: "manual:wh-1" })).status).toBe("sent");
    expect((await send("m-002", { destination: "member", cycleKey: "manual:wh-2" })).status).toBe("sent");
    const first = messagesFor("m-001")[0]!;
    const second = messagesFor("m-002")[0]!;
    await applyBillingStatusUpdate({ providerMessageId: String(first.providerMessageId), status: "delivered", at: "2026-10-30T02:00:00.000Z" });
    await applyBillingStatusUpdate({ providerMessageId: String(first.providerMessageId), status: "delivered", at: "2026-10-30T02:00:00.000Z" });
    await applyBillingStatusUpdate({ providerMessageId: String(first.providerMessageId), status: "sent", at: "2026-10-30T01:00:00.000Z" });
    await applyBillingStatusUpdate({ providerMessageId: "wamid.unknown", status: "failed", at: "2026-10-30T03:00:00.000Z" });
    expect(first.status).toBe("delivered");
    expect(second.status).toBe("sent");
  });

  it("TC-059 an abandoned queue can resume once and a live queue cannot be sent twice", async () => {
    harness.tables.whatsAppBillingMessage.push({
      id: "abandoned",
      tenantId: "tenant-a",
      receivableId: "m-001",
      cycleKey: "manual:abandoned",
      status: "queued",
      providerMessageId: "",
      createdAt: "2020-01-01T00:00:00.000Z",
      documentKind: "invoice",
    });
    expect((await send("m-001", { destination: "member", cycleKey: "manual:abandoned" })).status).toBe("sent");
    expect(providerMessages().filter((request) => documentParam(request.body, "document_number") === "INV-001")).toHaveLength(1);
    harness.tables.whatsAppBillingMessage.push({
      id: "live",
      tenantId: "tenant-a",
      receivableId: "m-004",
      cycleKey: "manual:live",
      status: "queued",
      providerMessageId: "",
      createdAt: new Date().toISOString(),
      documentKind: "invoice",
    });
    expect(await send("m-004", { destination: "member", cycleKey: "manual:live" })).toEqual({ status: "skipped", error: "Already reminded in this cycle." });
    expect(providerMessages().some((request) => documentParam(request.body, "document_number") === "INV-004")).toBe(false);
  });

  it("TC-062 TC-065 another tenant's parent and a tampered parent id are rejected", async () => {
    parent({ id: "foreign", name: "Other Tenant Co", phone: "+923001119999", centralized: true }, "tenant-b");
    member({ id: "foreign-member", name: "Other", phone: "03001110999", amount: 999, invoiceNo: "INV-FOREIGN", parentId: "foreign", tenantId: "tenant-b" });
    const bilal = harness.tables.receivable.find((row) => row.id === "m-001")!;
    bilal.parentId = "foreign";
    const crossed = await send("m-001", { trigger: "automation", cycleKey: "auto:foreign" });
    expect(crossed.status).toBe("sent");
    expect(providerMessages()[0]?.body.to).toBe("923001110011");
    expect(messagesFor("m-001")[0]?.parentId).toBe("");
    bilal.parentId = JADEED.id;
    const tampered = await send("m-001", { destination: "parent", expectedParentId: "comp-002", cycleKey: "manual:tamper" });
    expect(tampered).toEqual({ status: "skipped", error: "This invoice is not linked to the selected parent." });
    expect(await send("does-not-exist", { cycleKey: "manual:missing" })).toEqual({ status: "skipped", error: "Invoice was not found." });
    expect(providerMessages()).toHaveLength(1);
  });

  it("TC-063 TC-064 a user without manage or send permission is denied", async () => {
    const readOnly: ResolvedPermissions = { keys: new Set(["collections.receivables.view" as PermissionKey]), isSuperadminBypass: false };
    expect(() => requirePermission("collections.whatsapp.send" as PermissionKey, readOnly)).toThrow(/do not have access/i);
    expect(() => requirePermission("collections.manage" as PermissionKey, readOnly)).toThrow(/do not have access/i);
    session.current.permissions.keys = new Set(["collections.receivables.view"]);
    const before = harness.tables.collectionParent.find((row) => row.id === JADEED.id)?.whatsappPhone;
    await expect(saveCollectionParent({ id: JADEED.id, name: "Jadeed X", entityType: "company", whatsappPhone: "03009990000", centralizedDelivery: true })).rejects.toThrow(/do not have access/i);
    expect(harness.tables.collectionParent.find((row) => row.id === JADEED.id)?.whatsappPhone).toBe(before);
  });

  it("TC-066 TC-068 a tax return is loaded for that receivable only and tokens stay out of the log", async () => {
    harness.tables.collectionTaxReturn.push(
      { id: "tax-m-001", tenantId: "tenant-a", receivableId: "m-001", fileName: "bilal.pdf", fileData: Buffer.from("%PDF-1.4 BILAL-ONLY").toString("base64") },
      { id: "tax-m-002", tenantId: "tenant-a", receivableId: "m-002", fileName: "moiz.pdf", fileData: Buffer.from("%PDF-1.4 MOIZ-ONLY").toString("base64") },
    );
    expect((await send("m-001", { destination: "parent", expectedParentId: JADEED.id })).status).toBe("sent");
    expect(harness.uploads.map((file) => file.bytes)).toEqual([
      expect.stringContaining("INV-001 Bilal"),
      "%PDF-1.4 BILAL-ONLY",
    ]);
    expect(JSON.stringify(harness.tables.whatsAppBillingMessage)).not.toContain("company-token");
    expect(JSON.stringify(harness.tables.auditEvent)).not.toContain("company-token");
    const meta = await loadCollectionTaxReturnMeta("m-001");
    expect(meta).toEqual({ fileName: "bilal.pdf", fileSize: 0 });
    expect(harness.selects.some((select) => select.startsWith("collectionTaxReturn:") && select.includes("fileData") && select.includes("fileName,fileSize"))).toBe(false);
    expect(harness.selects).toContain("collectionTaxReturn:fileName,fileSize");
  });

  it("TC-076 TC-077 an unlinked member still sends on the existing individual path", async () => {
    const row = harness.tables.receivable.find((item) => item.id === "m-009")!;
    expect((await send("m-009", { cycleKey: "manual:individual" })).status).toBe("sent");
    expect(providerMessages()[0]?.body.to).toBe("923001110099");
    expect(documentParam(providerMessages()[0].body, "party_name")).toBe("Independent");
    expect(documentParam(providerMessages()[0].body, "document_label")).toBe("Payment request");
    expect(row).toMatchObject({ amountTotal: 7000, amountPaid: 0, parentId: null });
    const routed = resolveCollectionDestination({ mode: "unattended", memberName: "Independent", memberPhone: "03001110099", parent: null });
    expect(routed).toMatchObject({ ok: true, destination: { phone: "+923001110099", parentId: "" } });
  });

  it("TC-082 the four Jadeed X invoices send separately to one official number", async () => {
    const totals = new Map(harness.tables.receivable.filter((row) => String(row.id).startsWith("m-00") && Number(String(row.id).slice(2)) <= 4).map((row) => [row.id, { amountTotal: row.amountTotal, amountPaid: row.amountPaid }]));
    for (const [id, marker] of [["m-001", "BILAL"], ["m-002", "MOIZ"], ["m-003", "DAWOOD"], ["m-004", "IBRAHIM"]] as const) {
      harness.tables.collectionTaxReturn.push({
        id: `tax-${id}`, tenantId: "tenant-a", receivableId: id, fileName: `${marker}.pdf`, fileData: Buffer.from(`%PDF-1.4 ${marker}`).toString("base64"),
      });
    }
    const results = [];
    for (const id of ["m-001", "m-002", "m-003", "m-004"]) {
      results.push(await send(id, { destination: "parent", expectedParentId: JADEED.id }));
    }
    expect(results.every((result) => result.status === "sent")).toBe(true);
    const invoices = providerMessages().filter((request) => (request.body.template as { name: string }).name === "erp_party_document" && documentParam(request.body, "document_label").startsWith("Invoice for"));
    expect(invoices).toHaveLength(4);
    expect(new Set(invoices.map((request) => request.body.to))).toEqual(new Set(["923001110001"]));
    expect(invoices.map((request) => documentParam(request.body, "document_number")).sort()).toEqual(["INV-001", "INV-002", "INV-003", "INV-004"]);
    expect(invoices.map((request) => documentParam(request.body, "document_label")).sort()).toEqual(["Invoice for Bilal", "Invoice for Dawood", "Invoice for Ibrahim", "Invoice for Moiz"]);
    expect(harness.uploads.filter((file) => file.bytes.startsWith("%PDF-1.4 B") || file.bytes.includes("MOIZ") || file.bytes.includes("DAWOOD") || file.bytes.includes("IBRAHIM")).map((file) => file.bytes)).toEqual([
      "%PDF-1.4 BILAL", "%PDF-1.4 MOIZ", "%PDF-1.4 DAWOOD", "%PDF-1.4 IBRAHIM",
    ]);
    for (const [id, amounts] of totals) {
      expect(harness.tables.receivable.find((row) => row.id === id)).toMatchObject(amounts);
      expect(messagesFor(id).filter((row) => row.documentKind === "invoice")).toHaveLength(1);
    }
    expect(taxReturnLabelForMember("Bilal")).toBe("Tax return for Bilal");
  });

  it("retries a failed tax return without sending the invoice again", async () => {
    harness.tables.collectionTaxReturn.push({
      id: "tax-m-001",
      tenantId: "tenant-a",
      receivableId: "m-001",
      fileName: "bilal.pdf",
      fileData: Buffer.from("%PDF-1.4 BILAL-ONLY").toString("base64"),
    });
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      const body = init?.body ? JSON.parse(String(init.body)) as Record<string, unknown> : {};
      if (documentParam(body, "document_label").startsWith("Tax return")) {
        harness.requests.push({ url: String(url), body });
        return new Response(JSON.stringify({ error: { message: "media rejected", code: 100 } }), { status: 400 });
      }
      return harness.fetchImpl(String(url), init);
    });
    const first = await send("m-001", { destination: "parent", expectedParentId: JADEED.id, cycleKey: "manual:tax-retry" });
    expect(first.status).toBe("sent");
    expect(first.error).toMatch(/Tax return was not sent/);
    expect(messagesFor("m-001").map((row) => row.documentKind)).toEqual(["invoice", "tax_return"]);
    expect(messagesFor("m-001").find((row) => row.documentKind === "tax_return")?.status).toBe("failed");

    vi.stubGlobal("fetch", harness.fetchImpl);
    const before = providerMessages().filter((request) => documentParam(request.body, "document_label").startsWith("Invoice for")).length;
    const second = await send("m-001", { destination: "parent", expectedParentId: JADEED.id, cycleKey: "manual:tax-retry" });
    expect(second).toEqual({ status: "sent" });
    expect(providerMessages().filter((request) => documentParam(request.body, "document_label").startsWith("Invoice for"))).toHaveLength(before);
    expect(messagesFor("m-001").filter((row) => row.documentKind === "invoice")).toHaveLength(1);
    expect(messagesFor("m-001").find((row) => row.documentKind === "tax_return")?.status).toBe("sent");

    harness.tables.receivable.find((row) => row.id === "m-001")!.doNotMessage = true;
    const optedOut = await send("m-002", { destination: "parent", expectedParentId: JADEED.id, cycleKey: "manual:opt-window" });
    expect(optedOut.status).toBe("sent");
    harness.tables.receivable.find((row) => row.id === "m-002")!.doNotMessage = true;
    harness.tables.collectionTaxReturn.push({
      id: "tax-m-002",
      tenantId: "tenant-a",
      receivableId: "m-002",
      fileName: "moiz.pdf",
      fileData: Buffer.from("%PDF-1.4 MOIZ-ONLY").toString("base64"),
    });
    const blocked = await send("m-002", { destination: "parent", expectedParentId: JADEED.id, cycleKey: "manual:opt-window" });
    expect(blocked).toEqual({ status: "skipped", error: "This party opted out." });
    expect(messagesFor("m-002").some((row) => row.documentKind === "tax_return" && row.status === "sent")).toBe(false);
  });

  it("rejects a tax-return upload that is not a PDF", async () => {
    const form = new FormData();
    form.set("receivableId", "m-001");
    form.set("file", new File(["hello"], "notes.txt", { type: "text/plain" }));
    expect(await saveCollectionTaxReturn(form)).toEqual({ ok: false, message: "Tax return must be a PDF." });
    expect(harness.tables.collectionTaxReturn).toHaveLength(0);
  });
});
