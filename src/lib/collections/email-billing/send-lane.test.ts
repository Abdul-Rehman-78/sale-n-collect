import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  sendCompanyEmail: vi.fn(),
  emailBillingMessageUpdate: vi.fn(),
  emailBillingMessageCreate: vi.fn(),
  receivableFind: vi.fn(),
  templateFind: vi.fn(),
  existingFind: vi.fn(),
  companyDefaults: vi.fn(),
}));

vi.mock("@/lib/email-center/send", () => ({
  sendCompanyEmail: (...args: unknown[]) => mocks.sendCompanyEmail(...args),
}));

vi.mock("@/lib/db", () => ({
  db: {
    receivable: { findFirst: (...args: unknown[]) => mocks.receivableFind(...args) },
    emailBillingTemplate: { findFirst: (...args: unknown[]) => mocks.templateFind(...args) },
    collectionInvoice: {
      findMany: vi.fn(async () => [
        { receivableId: "r1", invoiceNo: "CI-1", status: "final", mergedIntoId: null, createdAt: "2026-11-01" },
      ]),
    },
    emailBillingMessage: {
      findFirst: (...args: unknown[]) => mocks.existingFind(...args),
      create: (...args: unknown[]) => mocks.emailBillingMessageCreate(...args),
      update: (...args: unknown[]) => mocks.emailBillingMessageUpdate(...args),
      updateManyReturning: vi.fn(async () => []),
      count: vi.fn(async () => 0),
    },
  },
}));

vi.mock("@/lib/email-center/company-defaults", () => ({
  loadCompanyMailDefaults: (...args: unknown[]) => mocks.companyDefaults(...args),
  withSignatureText: (text: string, signature: string | null | undefined) => (signature?.trim() ? `${text.trimEnd()}\n\n${signature.trim()}` : text),
}));

vi.mock("@/lib/tenant-scope", () => ({
  runUnscoped: (fn: () => unknown) => fn(),
}));

vi.mock("@/lib/company-context", () => ({
  resolveCompanyForTenant: vi.fn(async () => ({ name: "Acme Traders" })),
}));

vi.mock("@/lib/collections/whatsapp-billing/resolve-document", () => ({
  resolveBillingDocument: vi.fn(async () => ({ documentNumber: "CI-1" })),
}));

vi.mock("@/lib/collections/whatsapp-billing/document-pdf", () => ({
  loadBillingDocumentPdf: vi.fn(async () => ({
    ok: true,
    filename: "CI-1.pdf",
    content: Buffer.from("pdf"),
  })),
}));

import { sendEmailReminder, UNKNOWN_OUTCOME_MESSAGE } from "./service";

const RECEIVABLE = {
  id: "r1",
  tenantId: "tenant-a",
  partyName: "Buyer Co",
  referenceNo: "REF-1",
  contactEmail: "buyer@example.com",
  contactPhone: "",
  amountTotal: 1000,
  amountPaid: 0,
  status: "sent",
  doNotMessage: false,
  deletedAt: null,
  invoiceDate: "2026-11-01",
  dueDate: "2026-11-15",
};

const TEMPLATE = { id: "tpl-1", tenantId: "tenant-a", subject: "Invoice {{invoice_no}}", body: "Please pay." };

const OK = {
  ok: true,
  messageId: "msg-9",
  providerMessageId: "re_9",
  rfcMessageId: "<9@x>",
  transport: "resend",
  connectionKey: "resend_send",
  usedPlatformFallback: false,
};

function reminder(overrides: Partial<Parameters<typeof sendEmailReminder>[0]>) {
  return {
    tenantId: "tenant-a",
    receivableId: "r1",
    templateId: "tpl-1",
    cycleKey: `cycle-${Math.random().toString(36).slice(2)}`,
    trigger: "manual" as const,
    triggeredBy: "Moiz",
    createdBy: "user-1",
    to: "buyer@example.com",
    ...overrides,
  };
}

describe("email billing send lanes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.receivableFind.mockResolvedValue(RECEIVABLE);
    mocks.templateFind.mockResolvedValue(TEMPLATE);
    mocks.sendCompanyEmail.mockResolvedValue(OK);
    mocks.emailBillingMessageCreate.mockResolvedValue({ id: "bill-1" });
    mocks.emailBillingMessageUpdate.mockResolvedValue({});
    mocks.existingFind.mockResolvedValue(null);
    mocks.companyDefaults.mockResolvedValue(null);
  });

  it("a user-triggered reminder is the manual lane, tenant-scoped, linked to the receivable", async () => {
    const result = await sendEmailReminder(reminder({ trigger: "manual" }));

    expect(result).toEqual({ status: "sent" });
    expect(mocks.sendCompanyEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: "tenant-a",
        lane: "manual",
        purpose: "billing_reminder",
        domain: { domainType: "receivable", domainId: "r1" },
        sentByUserId: "user-1",
      }),
    );
  });

  it("a retry is a user action, so it stays on the manual lane", async () => {
    await sendEmailReminder(reminder({ trigger: "retry" }));

    expect(mocks.sendCompanyEmail.mock.calls[0][0].lane).toBe("manual");
  });

  it("a scheduled automation runs on the automation lane and records no user", async () => {
    await sendEmailReminder(
      reminder({ trigger: "automation", automationId: "auto-1", automationName: "Monthly", createdBy: null }),
    );

    const input = mocks.sendCompanyEmail.mock.calls[0][0];
    expect(input.lane).toBe("automation");
    expect(input.sentByUserId).toBeUndefined();
    expect(input.tenantId).toBe("tenant-a");
  });

  it("billing never uses the system lane, so it can never fall back to the platform route", async () => {
    await sendEmailReminder(reminder({ trigger: "manual" }));
    await sendEmailReminder(reminder({ trigger: "automation" }));

    for (const [input] of mocks.sendCompanyEmail.mock.calls as Array<[{ lane: string }]>) {
      expect(["manual", "automation"]).toContain(input.lane);
    }
  });

  it("writes the ledger id onto the billing message when sent", async () => {
    await sendEmailReminder(reminder({ trigger: "manual" }));

    expect(mocks.emailBillingMessageUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: "sent", emailMessageId: "msg-9", providerMessageId: "re_9" }),
      }),
    );
  });

  it("fails the billing message with the gateway copy and keeps the blocked ledger id", async () => {
    mocks.sendCompanyEmail.mockResolvedValue({
      ok: false,
      messageId: "msg-blocked",
      code: "EMAIL_SUPPRESSED",
      message: "One of the recipients has opted out or previously bounced, so the email was not sent.",
      retryable: false,
    });

    const result = await sendEmailReminder(reminder({ trigger: "manual" }));

    expect(result).toEqual({
      status: "failed",
      error: "One of the recipients has opted out or previously bounced, so the email was not sent.",
    });
    expect(mocks.emailBillingMessageUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: "failed", emailMessageId: "msg-blocked" }),
      }),
    );
  });

  it("never sends again a reminder whose outcome is unknown, even when the user retries it manually", async () => {
    mocks.existingFind.mockResolvedValue({
      id: "bill-old", status: "failed", error: UNKNOWN_OUTCOME_MESSAGE, cycleKey: "manual:2026-11-09", providerMessageId: "",
    });

    const result = await sendEmailReminder(reminder({ trigger: "manual", cycleKey: "manual:2026-11-09" }));

    expect(result).toEqual({ status: "skipped", error: UNKNOWN_OUTCOME_MESSAGE });
    expect(mocks.sendCompanyEmail).not.toHaveBeenCalled();
  });

  it("a queued row left behind by a crash is marked unknown, not re-sent", async () => {
    mocks.existingFind.mockResolvedValue({
      id: "bill-stuck", status: "queued", error: "", cycleKey: "auto:x:2026-11", providerMessageId: "",
      createdAt: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
    });

    const result = await sendEmailReminder(reminder({ trigger: "automation", cycleKey: "auto:x:2026-11", automationId: "auto-1" }));

    expect(result).toEqual({ status: "skipped", error: UNKNOWN_OUTCOME_MESSAGE });
    expect(mocks.sendCompanyEmail).not.toHaveBeenCalled();
    expect(mocks.emailBillingMessageUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "bill-stuck" }, data: { status: "failed", error: UNKNOWN_OUTCOME_MESSAGE } }),
    );
  });

  it("passes only the typed CC to the gateway, which adds the company defaults, and appends the signature", async () => {
    mocks.companyDefaults.mockResolvedValue({
      senderName: "Acme", replyTo: "", defaultCc: ["accounts@acme.test"], defaultBcc: ["audit@acme.test"],
      signature: "Acme Accounts", bankDetails: "",
    });

    await sendEmailReminder(reminder({ trigger: "manual", cc: "boss@acme.test" }));

    const input = mocks.sendCompanyEmail.mock.calls[0][0];
    expect(input.cc).toEqual(["boss@acme.test"]);
    expect(input.bcc).toBeUndefined();
    expect(input.text).toMatch(/Acme Accounts$/);
  });

  it("sends without a signature when the company has never saved the email control center", async () => {
    await sendEmailReminder(reminder({ trigger: "manual" }));

    const input = mocks.sendCompanyEmail.mock.calls[0][0];
    expect(input.cc).toEqual([]);
    expect(input.text).not.toMatch(/Acme Accounts/);
  });
});
