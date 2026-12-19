import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  loadAutomationRules: vi.fn(),
  buildDefaultEmailDraft: vi.fn(),
  createEmailLogRow: vi.fn(),
  deliverDocumentEmail: vi.fn(),
  getDocumentByRoute: vi.fn(),
  partyFind: vi.fn(),
  loadTenantEmailSettings: vi.fn(),
  requireTenantId: vi.fn(),
}));

vi.mock("@/lib/document-email/settings-store", () => ({
  loadAutomationRules: () => mocks.loadAutomationRules(),
  loadTenantEmailSettings: () => mocks.loadTenantEmailSettings(),
}));

vi.mock("@/lib/document-email/send-document-email", () => ({
  buildDefaultEmailDraft: (...args: unknown[]) => mocks.buildDefaultEmailDraft(...args),
  deliverDocumentEmail: (...args: unknown[]) => mocks.deliverDocumentEmail(...args),
}));

vi.mock("@/lib/document-email/queue", () => ({
  createEmailLogRow: (...args: unknown[]) => mocks.createEmailLogRow(...args),
}));

vi.mock("@/actions/documents", () => ({
  getDocumentByRoute: (...args: unknown[]) => mocks.getDocumentByRoute(...args),
}));

vi.mock("@/lib/db", () => ({
  db: {
    party: { findFirst: (...args: unknown[]) => mocks.partyFind(...args) },
  },
}));

vi.mock("@/lib/tenant-scope", () => ({
  requireTenantId: (...args: unknown[]) => mocks.requireTenantId(...args),
}));

import { sendAutomatedDocumentEmail } from "@/lib/document-email/automation";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireTenantId.mockResolvedValue("tenant-a");
  mocks.getDocumentByRoute.mockResolvedValue({ id: "doc-1", partyId: "p1", number: "SI-001" });
  mocks.partyFind.mockResolvedValue({ email: "buyer@example.com", name: "Buyer" });
  mocks.loadTenantEmailSettings.mockResolvedValue({
    defaultCc: "",
    defaultBcc: "",
    senderEmail: "billing@acme.com",
  });
  mocks.buildDefaultEmailDraft.mockResolvedValue({
    to: "buyer@example.com",
    fromEmail: "billing@acme.com",
    replyTo: "accounts@acme.com",
    subject: "Invoice SI-001",
    bodyHtml: "<p>Plain automated body</p>",
    bodyText: "Plain automated body",
  });
  mocks.createEmailLogRow.mockResolvedValue({ id: "log-auto" });
});

describe("sendAutomatedDocumentEmail", () => {
  it("does not use the branded follow-up shell even when the tenant is granted", async () => {
    await sendAutomatedDocumentEmail({
      documentType: "sale_invoice",
      documentId: "doc-1",
      trigger: "on_post",
    });

    expect(mocks.buildDefaultEmailDraft).toHaveBeenCalled();
    expect(mocks.deliverDocumentEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        bodyHtml: "<p>Plain automated body</p>",
      }),
    );
    const html = mocks.deliverDocumentEmail.mock.calls[0][0].bodyHtml as string;
    expect(html).not.toContain("jadeedx-services-logo");
  });

  it("sends on the automation lane for the tenant, linked to the document id", async () => {
    await sendAutomatedDocumentEmail({
      documentType: "sale_invoice",
      documentId: "SI-001",
      trigger: "on_post",
    });

    expect(mocks.deliverDocumentEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: "tenant-a",
        lane: "automation",
        logId: "log-auto",
        documentType: "sale_invoice",
        documentId: "doc-1",
      }),
    );
    expect(mocks.buildDefaultEmailDraft).toHaveBeenCalledWith("sale_invoice", "doc-1", "tenant-a");
  });

  it("never sends a teammate From or Reply-To override on the automatic path", async () => {
    await sendAutomatedDocumentEmail({
      documentType: "sale_invoice",
      documentId: "doc-1",
      trigger: "on_fbr_fiscalized",
    });

    const args = mocks.deliverDocumentEmail.mock.calls[0][0];
    expect(args).not.toHaveProperty("fromOverride");
    expect(args).not.toHaveProperty("replyToOverride");
    expect(args).not.toHaveProperty("fromEmail");
  });

  it("writes a skipped log without sending when the party has no email", async () => {
    mocks.partyFind.mockResolvedValue({ email: "", name: "Buyer" });
    mocks.buildDefaultEmailDraft.mockResolvedValue({
      to: "",
      fromEmail: "billing@acme.com",
      replyTo: "accounts@acme.com",
      subject: "Invoice SI-001",
      bodyHtml: "<p>x</p>",
      bodyText: "x",
    });

    await sendAutomatedDocumentEmail({
      documentType: "sale_invoice",
      documentId: "doc-1",
      trigger: "on_post",
    });

    expect(mocks.deliverDocumentEmail).not.toHaveBeenCalled();
    expect(mocks.createEmailLogRow).toHaveBeenCalledWith(expect.objectContaining({ status: "skipped" }));
  });
});
