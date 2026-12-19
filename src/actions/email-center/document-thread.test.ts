import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireSessionPermissions: vi.fn(),
  guardPermission: vi.fn(),
  getDocumentByRoute: vi.fn(),
  listForDomain: vi.fn(),
  documentEmailLogFindMany: vi.fn(),
  requireTenantId: vi.fn(),
}));

vi.mock("@/lib/permissions/session-guard", () => ({
  requireSessionPermissions: (...args: unknown[]) => mocks.requireSessionPermissions(...args),
  guardPermission: (...args: unknown[]) => mocks.guardPermission(...args),
}));

vi.mock("@/lib/permissions/document-actions", () => ({
  documentViewKey: (type: string) => `sales.${type}.view`,
}));

vi.mock("@/actions/documents", () => ({
  getDocumentByRoute: (...args: unknown[]) => mocks.getDocumentByRoute(...args),
}));

vi.mock("@/lib/email-center/store", () => ({
  createEmailCenterStores: () => ({
    messages: { listForDomain: (...args: unknown[]) => mocks.listForDomain(...args) },
  }),
}));

vi.mock("@/lib/db", () => ({
  db: {
    documentEmailLog: {
      findMany: (...args: unknown[]) => mocks.documentEmailLogFindMany(...args),
    },
  },
}));

vi.mock("@/lib/tenant-scope", () => ({
  requireTenantId: (...args: unknown[]) => mocks.requireTenantId(...args),
}));

import {
  loadDocumentEmailStatusesAction,
  loadDocumentEmailThreadAction,
} from "@/actions/email-center/document-thread";

const SESSION = { user: { id: "user-1" }, permissions: new Set(["sales.sale_invoice.view"]) };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.guardPermission.mockReset();
  mocks.requireSessionPermissions.mockResolvedValue(SESSION);
  mocks.requireTenantId.mockResolvedValue("tenant-a");
  mocks.getDocumentByRoute.mockResolvedValue({ id: "doc-1", number: "SI-001" });
  mocks.listForDomain.mockResolvedValue([]);
  mocks.documentEmailLogFindMany.mockResolvedValue([]);
});

describe("loadDocumentEmailThreadAction", () => {
  it("requires the document's view permission before reading the ledger", async () => {
    mocks.guardPermission.mockImplementation(() => {
      throw new Error("You do not have access to this action.");
    });

    await expect(loadDocumentEmailThreadAction("sale_invoice", "SI-001")).rejects.toThrow(
      "You do not have access to this action.",
    );
    expect(mocks.guardPermission).toHaveBeenCalledWith("sales.sale_invoice.view", SESSION.permissions);
    expect(mocks.listForDomain).not.toHaveBeenCalled();
  });

  it("reads ledger rows scoped to the tenant and the document id", async () => {
    await loadDocumentEmailThreadAction("sale_invoice", "SI-001");

    expect(mocks.listForDomain).toHaveBeenCalledWith(
      "tenant-a",
      { domainType: "sale_invoice", domainId: "doc-1" },
      50,
    );
  });

  it("returns nothing when the document does not exist", async () => {
    mocks.getDocumentByRoute.mockResolvedValue(null);

    await expect(loadDocumentEmailThreadAction("sale_invoice", "missing")).resolves.toEqual([]);
    expect(mocks.listForDomain).not.toHaveBeenCalled();
  });

  it("returns redacted rows: no provider ids, RFC ids, or bodies, and failure copy instead of raw codes", async () => {
    mocks.listForDomain.mockResolvedValue([
      {
        id: "msg-1",
        tenantId: "tenant-a",
        direction: "outbound",
        lane: "manual",
        purpose: "document",
        connectionKey: "resend_send",
        provider: "resend",
        status: "failed",
        fromEmail: "billing@acme.com",
        toEmails: ["buyer@example.com"],
        ccEmails: [],
        bccEmails: [],
        subject: "Invoice SI-001",
        providerMessageId: "re_secret",
        rfcMessageId: "<secret@x>",
        inReplyTo: "",
        referencesHeader: "",
        externalMessageId: "",
        idempotencyKey: "document-email:log-1:1",
        domainType: "sale_invoice",
        domainId: "doc-1",
        usedPlatformFallback: false,
        errorCode: "EMAIL_QUOTA_BLOCKED",
        errorMessage: "raw provider text",
        sentByUserId: "user-1",
        sentAt: null,
        statusUpdatedAt: "2026-11-07T10:00:00.000Z",
        createdAt: "2026-11-07T09:59:00.000Z",
      },
    ]);

    const [entry] = await loadDocumentEmailThreadAction("sale_invoice", "SI-001");

    expect(entry).toEqual({
      id: "msg-1",
      direction: "outbound",
      status: "failed",
      subject: "Invoice SI-001",
      fromEmail: "billing@acme.com",
      toEmails: ["buyer@example.com"],
      purpose: "document",
      createdAt: "2026-11-07T09:59:00.000Z",
      sentAt: null,
      failureMessage: "The daily email limit for this company has been reached. Try again later.",
    });
    expect(JSON.stringify(entry)).not.toContain("re_secret");
    expect(JSON.stringify(entry)).not.toContain("raw provider text");
  });

  it("includes inbound replies as their own rows", async () => {
    mocks.listForDomain.mockResolvedValue([
      {
        id: "in-1",
        direction: "inbound",
        status: "received",
        subject: "Re: Invoice",
        fromEmail: "buyer@example.com",
        toEmails: ["billing@acme.com"],
        purpose: "",
        createdAt: "2026-11-07T11:00:00.000Z",
        sentAt: null,
        errorCode: "",
      },
    ]);

    const [entry] = await loadDocumentEmailThreadAction("sale_invoice", "SI-001");

    expect(entry).toMatchObject({ direction: "inbound", status: "received", failureMessage: "" });
  });
});

describe("loadDocumentEmailStatusesAction", () => {
  it("loads statuses for many documents in one query and keeps the latest per document", async () => {
    mocks.documentEmailLogFindMany.mockResolvedValue([
      { documentId: "doc-1", status: "failed" },
      { documentId: "doc-1", status: "sent" },
      { documentId: "doc-2", status: "queued" },
    ]);

    const statuses = await loadDocumentEmailStatusesAction("sale_invoice", ["doc-1", "doc-2", "doc-1"]);

    expect(mocks.documentEmailLogFindMany).toHaveBeenCalledTimes(1);
    expect(mocks.documentEmailLogFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { tenantId: "tenant-a", documentType: "sale_invoice", documentId: { in: ["doc-1", "doc-2"] } },
      }),
    );
    expect(statuses).toEqual({ "doc-1": "failed", "doc-2": "queued" });
  });

  it("returns an empty map without querying when there are no ids", async () => {
    await expect(loadDocumentEmailStatusesAction("sale_invoice", [])).resolves.toEqual({});
    expect(mocks.documentEmailLogFindMany).not.toHaveBeenCalled();
  });

  it("caps the batch at 100 documents", async () => {
    const ids = Array.from({ length: 150 }, (_, i) => `doc-${i}`);

    await loadDocumentEmailStatusesAction("sale_invoice", ids);

    const call = mocks.documentEmailLogFindMany.mock.calls[0][0] as {
      where: { documentId: { in: string[] } };
    };
    expect(call.where.documentId.in).toHaveLength(100);
  });

  it("requires the view permission for the document type", async () => {
    mocks.guardPermission.mockImplementation(() => {
      throw new Error("denied");
    });

    await expect(loadDocumentEmailStatusesAction("sale_invoice", ["doc-1"])).rejects.toThrow("denied");
    expect(mocks.documentEmailLogFindMany).not.toHaveBeenCalled();
  });
});
