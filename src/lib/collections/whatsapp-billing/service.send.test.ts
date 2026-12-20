import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  receivableFind: vi.fn(),
  templateFind: vi.fn(),
  messageFind: vi.fn(),
  messageCreate: vi.fn(),
  messageUpdate: vi.fn(),
  invoiceFind: vi.fn(),
  auditCreate: vi.fn(),
  company: vi.fn(),
  account: vi.fn(),
  approvalForWaba: vi.fn(),
  definition: vi.fn(),
  definitionForWaba: vi.fn(),
  upload: vi.fn(),
  loadPdf: vi.fn(),
  parentFind: vi.fn(),
  taxFind: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    receivable: { findFirst: (...args: unknown[]) => mocks.receivableFind(...args), findMany: vi.fn(async () => []) },
    document: { findMany: vi.fn(async () => []) },
    whatsAppBillingTemplate: {
      findFirst: (...args: unknown[]) => mocks.templateFind(...args),
      update: vi.fn(async () => ({})),
    },
    whatsAppBillingMessage: {
      findFirst: (...args: unknown[]) => mocks.messageFind(...args),
      create: (...args: unknown[]) => mocks.messageCreate(...args),
      update: (...args: unknown[]) => mocks.messageUpdate(...args),
    },
    collectionInvoice: { findMany: (...args: unknown[]) => mocks.invoiceFind(...args) },
    collectionParent: { findFirst: (...args: unknown[]) => mocks.parentFind(...args), findMany: vi.fn(async () => []) },
    collectionTaxReturn: { findFirst: (...args: unknown[]) => mocks.taxFind(...args) },
    auditEvent: { create: (...args: unknown[]) => mocks.auditCreate(...args) },
  },
}));

vi.mock("@/lib/company-context", () => ({
  resolveCompanyForTenant: (...args: unknown[]) => mocks.company(...args),
}));

vi.mock("@/lib/whatsapp/company-connection", () => ({
  resolveCompanyWhatsAppSendingAccount: (...args: unknown[]) => mocks.account(...args),
}));

vi.mock("@/lib/whatsapp/meta-message-templates", () => ({
  getMetaTemplateApproval: vi.fn(async () => ({ state: "approved" })),
  getMetaTemplateApprovalForWaba: (...args: unknown[]) => mocks.approvalForWaba(...args),
  getMetaMessageTemplateDefinition: (...args: unknown[]) => mocks.definition(...args),
  getMetaMessageTemplateDefinitionForWaba: (...args: unknown[]) => mocks.definitionForWaba(...args),
}));

vi.mock("@/lib/whatsapp/upload-media", () => ({
  uploadWhatsAppDocument: (...args: unknown[]) => mocks.upload(...args),
}));

vi.mock("@/lib/collections/whatsapp-billing/document-pdf", () => ({
  loadBillingDocumentPdf: (...args: unknown[]) => mocks.loadPdf(...args),
}));

import { sendBillingReminder } from "@/lib/collections/whatsapp-billing/service";

const RECEIVABLE = {
  id: "rcv-1",
  deletedAt: null,
  amountTotal: 5000,
  amountPaid: 0,
  doNotMessage: false,
  contactPhone: "03001234567",
  partyName: "Noor Solutions",
  referenceNo: "RCV-2026-000339",
  invoiceDate: "2026-09-01",
  dueDate: "2026-09-25",
  tenantId: "tenant-a",
};

function jsonResponse(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
}

beforeEach(() => {
  vi.clearAllMocks();
  delete process.env.WHATSAPP_BILLING_DRY_RUN;
  mocks.receivableFind.mockResolvedValue(RECEIVABLE);
  mocks.templateFind.mockResolvedValue({
    id: "tpl-1",
    name: "Friendly reminder",
    metaTemplateName: "jadeedx_billing_friendly",
  });
  mocks.messageFind.mockResolvedValue(null);
  mocks.messageCreate.mockResolvedValue({ id: "msg-1" });
  mocks.messageUpdate.mockResolvedValue({});
  mocks.invoiceFind.mockResolvedValue([{
    id: "inv-1",
    receivableId: "rcv-1",
    invoiceNo: "COL-1",
    status: "final",
    createdAt: "2026-10-03T00:00:00.000Z",
    mergedIntoId: null,
  }]);
  mocks.auditCreate.mockResolvedValue({});
  mocks.company.mockResolvedValue({ name: "Amekit Sales and Collect" });
  mocks.loadPdf.mockResolvedValue({
    ok: true,
    filename: "RCV-2026-000339.pdf",
    content: Buffer.from("%PDF-1.4"),
    documentLabel: "Payment request",
  });
  mocks.account.mockResolvedValue({
    status: "ready",
    source: "own",
    accessToken: "company-token",
    phoneNumberId: "999",
    wabaId: "888",
    tenantId: "tenant-a",
  });
  mocks.approvalForWaba.mockResolvedValue({ state: "approved" });
  mocks.definition.mockResolvedValue(null);
  mocks.definitionForWaba.mockResolvedValue(null);
  mocks.upload.mockResolvedValue({ ok: true, mediaId: "media_abc" });
  mocks.parentFind.mockResolvedValue(null);
  mocks.taxFind.mockResolvedValue(null);
});

describe("sendBillingReminder", () => {
  it("posts erp_party_document with Friendly reminder on the company account", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ messages: [{ id: "wamid.BILL" }] }));
    vi.stubGlobal("fetch", fetchImpl);

    const result = await sendBillingReminder({
      tenantId: "tenant-a",
      receivableId: "rcv-1",
      templateId: "tpl-1",
      cycleKey: "manual:2026-10-23",
      trigger: "manual",
      triggeredBy: "Abdullah",
      createdBy: "user-1",
    });

    expect(result).toEqual({ status: "sent" });
    expect(mocks.approvalForWaba).toHaveBeenCalledWith(
      expect.objectContaining({ templateName: "erp_party_document", wabaId: "888", accessToken: "company-token" }),
    );
    expect(mocks.upload).toHaveBeenCalledWith(
      expect.any(Buffer),
      expect.objectContaining({ accessToken: "company-token", phoneNumberId: "999" }),
    );
    const messageCall = (fetchImpl.mock.calls as unknown as Array<[string, RequestInit]>).find((call) =>
      String(call[0]).includes("/messages"),
    );
    expect(messageCall).toBeDefined();
    expect(messageCall?.[1].headers).toMatchObject({ Authorization: "Bearer company-token" });
    const body = JSON.parse(String(messageCall?.[1].body));
    expect(body.template.name).toBe("erp_party_document");
    expect(body.template.components[0].parameters[0].document.id).toBe("media_abc");
    const notice = body.template.components[1].parameters.find(
      (parameter: { parameter_name?: string }) => parameter.parameter_name === "notice_type",
    );
    expect(notice.text).toBe("Friendly reminder");
    const label = body.template.components[1].parameters.find(
      (parameter: { parameter_name?: string }) => parameter.parameter_name === "document_label",
    );
    expect(label.text).toBe("Payment request");
  });

  it.each([
    ["Friendly reminder", "Friendly reminder"],
    ["Overdue notice", "Overdue notice"],
  ])("posts %s with exactly the approved reminder parameters", async (name, notice) => {
    const approvedBody = "Hello *{{party_name}}.* \n\nThis is your *{{notice_type}}*.\n\nPlease find your *{{document_label}}* \nNumber *{{document_number}}*\nDated *{{document_date}}*\nFrom *{{company_name}}* attached to this message. \n\nThe total is *{{total_amount}}*. The due date is *{{due_date}}*. \n\nThe balance is *{{balance_amount}}*. \n\nThank you for your business.";
    mocks.templateFind.mockResolvedValue({
      id: "tpl-1",
      name,
      metaTemplateName: "erp_party_document",
    });
    mocks.definitionForWaba.mockResolvedValue({ bodyText: approvedBody, status: "APPROVED" });
    const fetchImpl = vi.fn(async () => jsonResponse({ messages: [{ id: "wamid.REMIND" }] }));
    vi.stubGlobal("fetch", fetchImpl);

    const result = await sendBillingReminder({
      tenantId: "tenant-a",
      receivableId: "rcv-1",
      templateId: "tpl-1",
      cycleKey: "manual:2026-10-23",
      trigger: "manual",
      triggeredBy: "Abdullah",
      createdBy: "user-1",
    });

    expect(result).toEqual({ status: "sent" });
    expect(mocks.approvalForWaba).toHaveBeenCalledWith(
      expect.objectContaining({ templateName: "erp_party_document" }),
    );
    const messageCall = (fetchImpl.mock.calls as unknown as Array<[string, RequestInit]>).find((call) =>
      String(call[0]).includes("/messages"),
    );
    const body = JSON.parse(String(messageCall?.[1].body));
    expect(body.template.name).toBe("erp_party_document");
    const names = body.template.components[1].parameters.map(
      (parameter: { parameter_name?: string }) => parameter.parameter_name,
    );
    expect(names).toEqual([
      "party_name",
      "notice_type",
      "document_label",
      "document_number",
      "document_date",
      "company_name",
      "total_amount",
      "due_date",
      "balance_amount",
    ]);
    const noticeParam = body.template.components[1].parameters.find(
      (parameter: { parameter_name?: string }) => parameter.parameter_name === "notice_type",
    );
    expect(noticeParam.text).toBe(notice);
  });

  it("posts erp_party_document_first_notice without notice_type", async () => {
    mocks.templateFind.mockResolvedValue({
      id: "tpl-1",
      name: "First Notice",
      metaTemplateName: "erp_party_document_first_notice",
    });
    const fetchImpl = vi.fn(async () => jsonResponse({ messages: [{ id: "wamid.FIRST" }] }));
    vi.stubGlobal("fetch", fetchImpl);

    const result = await sendBillingReminder({
      tenantId: "tenant-a",
      receivableId: "rcv-1",
      templateId: "tpl-1",
      cycleKey: "manual:2026-10-23",
      trigger: "manual",
      triggeredBy: "Abdullah",
      createdBy: "user-1",
    });

    expect(result).toEqual({ status: "sent" });
    expect(mocks.approvalForWaba).toHaveBeenCalledWith(
      expect.objectContaining({ templateName: "erp_party_document_first_notice" }),
    );
    const messageCall = (fetchImpl.mock.calls as unknown as Array<[string, RequestInit]>).find((call) =>
      String(call[0]).includes("/messages"),
    );
    const body = JSON.parse(String(messageCall?.[1].body));
    expect(body.template.name).toBe("erp_party_document_first_notice");
    const names = body.template.components[1].parameters.map(
      (parameter: { parameter_name?: string }) => parameter.parameter_name,
    );
    expect(names).not.toContain("notice_type");
    expect(names).not.toContain("due_date");
    expect(names).not.toContain("balance_amount");
    expect(names).toContain("party_name");
    expect(names).toContain("total_amount");
  });

  it("rejects an unknown First Notice placeholder before rendering the PDF", async () => {
    mocks.templateFind.mockResolvedValue({
      id: "tpl-1",
      name: "First Notice",
      metaTemplateName: "erp_party_document_first_notice",
    });
    mocks.definitionForWaba.mockResolvedValue({
      bodyText: "Respected {{party_name}}. The reference is {{custom_slot}}.",
      status: "APPROVED",
    });

    const result = await sendBillingReminder({
      tenantId: "tenant-a",
      receivableId: "rcv-1",
      templateId: "tpl-1",
      cycleKey: "manual:2026-10-23",
      trigger: "manual",
      triggeredBy: "Abdullah",
      createdBy: "user-1",
    });

    expect(result).toEqual({
      status: "failed",
      error: "The approved WhatsApp template includes {{custom_slot}}, which this message cannot fill.",
    });
    expect(mocks.loadPdf).not.toHaveBeenCalled();
    expect(mocks.upload).not.toHaveBeenCalled();
  });

  it("skips an invalid phone before calling WhatsApp", async () => {
    const fetchImpl = vi.fn();
    vi.stubGlobal("fetch", fetchImpl);
    mocks.receivableFind.mockResolvedValue({ ...RECEIVABLE, contactPhone: "abc" });

    const result = await sendBillingReminder({
      tenantId: "tenant-a",
      receivableId: "rcv-1",
      templateId: "tpl-1",
      cycleKey: "manual:2026-10-23",
      trigger: "manual",
      triggeredBy: "Abdullah",
      createdBy: "user-1",
    });

    expect(result).toEqual({ status: "skipped", error: "Phone number is not a valid mobile." });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(mocks.upload).not.toHaveBeenCalled();
  });

  it("skips a receivable already reminded in this cycle", async () => {
    const fetchImpl = vi.fn();
    vi.stubGlobal("fetch", fetchImpl);
    mocks.messageFind.mockResolvedValue({ id: "msg-old", status: "sent" });

    const result = await sendBillingReminder({
      tenantId: "tenant-a",
      receivableId: "rcv-1",
      templateId: "tpl-1",
      cycleKey: "manual:2026-10-23",
      trigger: "manual",
      triggeredBy: "Abdullah",
      createdBy: "user-1",
    });

    expect(result).toEqual({ status: "skipped", error: "Already reminded in this cycle." });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(mocks.messageCreate).not.toHaveBeenCalled();
  });

  it("sends each member invoice to the same parent number", async () => {
    mocks.parentFind.mockResolvedValue({
      id: "parent-1",
      name: "North Group",
      whatsappPhone: "+923009998877",
      centralizedDelivery: true,
    });
    const fetchImpl = vi.fn(async () => jsonResponse({ messages: [{ id: "wamid.PARENT" }] }));
    vi.stubGlobal("fetch", fetchImpl);
    const members = ["Ayesha", "Bilal", "Sara", "Omar"];

    for (const [index, partyName] of members.entries()) {
      mocks.invoiceFind.mockResolvedValue([{
        id: `inv-${index}`,
        receivableId: `rcv-${index}`,
        invoiceNo: `COL-${index + 1}`,
        status: "final",
        createdAt: "2026-10-03T00:00:00.000Z",
        mergedIntoId: null,
      }]);
      mocks.receivableFind.mockResolvedValue({
        ...RECEIVABLE,
        id: `rcv-${index}`,
        partyName,
        parentId: "parent-1",
      });
      const result = await sendBillingReminder({
        tenantId: "tenant-a",
        receivableId: `rcv-${index}`,
        templateId: "tpl-1",
        cycleKey: "manual:2026-10-29",
        trigger: "manual",
        triggeredBy: "Abdullah",
        createdBy: "user-1",
        destination: "parent",
        expectedParentId: "parent-1",
      });
      expect(result).toEqual({ status: "sent" });
    }

    const created = mocks.messageCreate.mock.calls.map((call) => (call[0] as { data: { phone: string; documentKind: string; partyName: string } }).data);
    expect(created).toHaveLength(4);
    expect(created.every((row) => row.phone === "+923009998877" && row.documentKind === "invoice")).toBe(true);
    expect(created.map((row) => row.partyName)).toEqual(members);
    const bodies = (fetchImpl.mock.calls as unknown as Array<[string, RequestInit]>)
      .filter((call) => String(call[0]).includes("/messages"))
      .map((call) => JSON.parse(String(call[1].body)));
    expect(bodies).toHaveLength(4);
    expect(bodies.every((body) => body.to === "923009998877")).toBe(true);
    expect(bodies.map((body) => body.template.components[1].parameters.find(
      (parameter: { parameter_name?: string }) => parameter.parameter_name === "party_name",
    ).text)).toEqual(["North Group", "North Group", "North Group", "North Group"]);
    expect(bodies.map((body) => body.template.components[1].parameters.find(
      (parameter: { parameter_name?: string }) => parameter.parameter_name === "document_label",
    ).text)).toEqual(members.map((name) => `Invoice for ${name}`));
  });

  it("sends a tax-return PDF as its own message and keeps a Meta failure off the invoice", async () => {
    mocks.parentFind.mockResolvedValue({
      id: "parent-1",
      name: "North Group",
      whatsappPhone: "+923009998877",
      centralizedDelivery: false,
    });
    mocks.receivableFind.mockResolvedValue({ ...RECEIVABLE, parentId: "parent-1" });
    mocks.taxFind.mockResolvedValue({ fileName: "return.pdf", fileData: Buffer.from("%PDF-1.4").toString("base64") });
    let calls = 0;
    const fetchImpl = vi.fn(async () => {
      calls += 1;
      if (calls === 1) return jsonResponse({ messages: [{ id: "wamid.INVOICE" }] });
      return jsonResponse({ error: { message: "media rejected", code: 100 } });
    });
    vi.stubGlobal("fetch", fetchImpl);

    const result = await sendBillingReminder({
      tenantId: "tenant-a",
      receivableId: "rcv-1",
      templateId: "tpl-1",
      cycleKey: "manual:2026-10-29",
      trigger: "manual",
      triggeredBy: "Abdullah",
      createdBy: "user-1",
      destination: "parent",
      expectedParentId: "parent-1",
    });

    expect(result.status).toBe("sent");
    expect(result.error).toMatch(/Tax return was not sent/);
    const created = mocks.messageCreate.mock.calls.map((call) => (call[0] as { data: { cycleKey: string; documentKind: string; status: string } }).data);
    expect(created.map((row) => row.documentKind)).toEqual(["invoice", "tax_return"]);
    expect(created.map((row) => row.cycleKey)).toEqual(["manual:2026-10-29", "manual:2026-10-29:tax_return"]);
    const updates = mocks.messageUpdate.mock.calls.map((call) => (call[0] as { data: { status?: string } }).data.status);
    expect(updates).toContain("sent");
    expect(updates).toContain("failed");
    expect(updates.filter((status) => status === "failed")).toHaveLength(1);
  });

  it("does not send either document again on a second click", async () => {
    mocks.parentFind.mockResolvedValue({
      id: "parent-1",
      name: "North Group",
      whatsappPhone: "+923009998877",
      centralizedDelivery: true,
    });
    mocks.receivableFind.mockResolvedValue({ ...RECEIVABLE, parentId: "parent-1" });
    mocks.taxFind.mockResolvedValue({ fileName: "return.pdf", fileData: Buffer.from("%PDF-1.4").toString("base64") });
    const sent = new Set<string>();
    mocks.messageFind.mockImplementation(async (args: { where?: { cycleKey?: string } }) => {
      const key = args?.where?.cycleKey ?? "";
      return sent.has(key) ? { id: `old-${key}`, status: "sent" } : null;
    });
    mocks.messageCreate.mockImplementation(async (args: { data: { cycleKey: string } }) => {
      sent.add(args.data.cycleKey);
      return { id: `msg-${args.data.cycleKey}` };
    });
    const fetchImpl = vi.fn(async () => jsonResponse({ messages: [{ id: "wamid.ONCE" }] }));
    vi.stubGlobal("fetch", fetchImpl);
    const input = {
      tenantId: "tenant-a",
      receivableId: "rcv-1",
      templateId: "tpl-1",
      cycleKey: "manual:2026-10-29",
      trigger: "manual" as const,
      triggeredBy: "Abdullah",
      createdBy: "user-1",
      destination: "parent" as const,
      expectedParentId: "parent-1",
    };

    expect(await sendBillingReminder(input)).toEqual({ status: "sent" });
    expect(await sendBillingReminder(input)).toEqual({ status: "skipped", error: "Already reminded in this cycle." });
    expect(mocks.messageCreate).toHaveBeenCalledTimes(2);
    expect((fetchImpl.mock.calls as unknown[]).filter((call) => String((call as [string])[0]).includes("/messages"))).toHaveLength(2);
  });

  it("skips an unattended send when centralized delivery has an invalid number", async () => {
    mocks.parentFind.mockResolvedValue({
      id: "parent-1",
      name: "North Group",
      whatsappPhone: "not-a-phone",
      centralizedDelivery: true,
    });
    mocks.receivableFind.mockResolvedValue({ ...RECEIVABLE, parentId: "parent-1" });
    const fetchImpl = vi.fn();
    vi.stubGlobal("fetch", fetchImpl);

    const result = await sendBillingReminder({
      tenantId: "tenant-a",
      receivableId: "rcv-1",
      templateId: "tpl-1",
      cycleKey: "2026-10-29",
      trigger: "automation",
      triggeredBy: "Monthly",
      createdBy: null,
    });

    expect(result).toEqual({ status: "skipped", error: "Parent WhatsApp number is not a valid mobile." });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(mocks.messageCreate).not.toHaveBeenCalled();
  });

  it("keeps an unlinked receivable on the member phone and wording", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ messages: [{ id: "wamid.MEMBER" }] }));
    vi.stubGlobal("fetch", fetchImpl);

    const result = await sendBillingReminder({
      tenantId: "tenant-a",
      receivableId: "rcv-1",
      templateId: "tpl-1",
      cycleKey: "2026-10-29",
      trigger: "automation",
      triggeredBy: "Monthly",
      createdBy: null,
    });

    expect(result).toEqual({ status: "sent" });
    const created = (mocks.messageCreate.mock.calls[0][0] as { data: { phone: string; parentId: string } }).data;
    expect(created.phone).toBe("+923001234567");
    expect(created.parentId).toBe("");
    const messageCall = (fetchImpl.mock.calls as unknown as Array<[string, RequestInit]>).find((call) =>
      String(call[0]).includes("/messages"),
    );
    const body = JSON.parse(String(messageCall?.[1].body));
    const party = body.template.components[1].parameters.find(
      (parameter: { parameter_name?: string }) => parameter.parameter_name === "party_name",
    );
    const label = body.template.components[1].parameters.find(
      (parameter: { parameter_name?: string }) => parameter.parameter_name === "document_label",
    );
    expect(party.text).toBe("Noor Solutions");
    expect(label.text).toBe("Payment request");
  });
});
