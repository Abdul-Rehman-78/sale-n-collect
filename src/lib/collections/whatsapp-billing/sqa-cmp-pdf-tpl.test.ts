import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { billingDbMockExports, getBillingTestHarness } from "@/lib/collections/whatsapp-billing/testing/hoisted-memory";

const memory = getBillingTestHarness().memory;
const partySend = vi.hoisted(() =>
  vi.fn(async (_args?: {
    filename?: string;
    values?: { documentNumber?: string; documentLabel?: string; balanceAmount?: string; noticeType?: string };
  }): Promise<{ ok: boolean; providerMessageId?: string; error?: string; retryable?: boolean }> => ({
    ok: true,
    providerMessageId: "wamid.cmp",
  })),
);
const accountState = vi.hoisted(() => ({
  status: "ready" as "ready" | "unavailable",
  source: "platform" as "platform" | "own",
  accessToken: "platform-token",
  phoneNumberId: "phone-platform",
  wabaId: "waba-1",
  tenantId: "tenant-a",
  reason: "not_connected",
}));
const uploadState = vi.hoisted(() => ({ ok: true as boolean, mediaId: "media-1", message: "upload failed" }));
const metaDefinition = vi.hoisted(() => ({ bodyText: "" as string | undefined }));

const sessionActor = vi.hoisted(() => ({
  tenantId: "tenant-a",
  userId: "user-full",
  name: "U-FULL",
  keys: new Set([
    "collections.receivables.view",
    "collections.whatsapp.view",
    "collections.whatsapp.send",
    "collections.whatsapp.automate",
  ]),
}));

vi.mock("@/lib/db", () => billingDbMockExports());
vi.mock("@/lib/company-context", () => ({
  resolveCompanyForTenant: async (tenantId: string) =>
    tenantId === "tenant-empty" ? { name: "" } : { name: "Amekit Sales and Collect" },
}));
vi.mock("@/lib/tenant-scope", () => ({
  requireTenantId: async () => sessionActor.tenantId,
  runUnscoped: (fn: () => unknown) => fn(),
}));
vi.mock("@/lib/permissions/session-guard", () => ({
  requireSessionPermissions: async () => ({
    user: {
      id: sessionActor.userId,
      role: "admin",
      tenantId: sessionActor.tenantId,
      email: "t@test.com",
      name: sessionActor.name,
    },
    permissions: { keys: sessionActor.keys, isSuperadminBypass: false },
  }),
  guardPermission: (key: string, perms: { keys: Set<string> }) => {
    if (!perms.keys.has(key)) {
      const err = new Error("denied");
      err.name = "PermissionDeniedError";
      throw err;
    }
  },
  isPermissionDenied: (err: unknown) => err instanceof Error && err.name === "PermissionDeniedError",
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/whatsapp/company-connection", () => ({
  resolveCompanyWhatsAppSendingAccount: async () => {
    if (accountState.status !== "ready") {
      return { status: "unavailable", reason: accountState.reason };
    }
    return {
      status: "ready",
      source: accountState.source,
      accessToken: accountState.accessToken,
      phoneNumberId: accountState.phoneNumberId,
      wabaId: accountState.wabaId,
      tenantId: accountState.tenantId,
    };
  },
}));
vi.mock("@/lib/whatsapp/meta-message-templates", () => ({
  getMetaMessageTemplateDefinition: vi.fn(async () =>
    metaDefinition.bodyText ? { bodyText: metaDefinition.bodyText } : null,
  ),
  getMetaMessageTemplateDefinitionForWaba: vi.fn(async () =>
    metaDefinition.bodyText ? { bodyText: metaDefinition.bodyText } : null,
  ),
  getMetaTemplateApproval: vi.fn(async () => ({ state: "approved" })),
  getMetaTemplateApprovalForWaba: vi.fn(async () => ({ state: "approved" })),
}));
vi.mock("@/lib/whatsapp/upload-media", () => ({
  uploadWhatsAppDocument: vi.fn(async () =>
    uploadState.ok ? { ok: true, mediaId: uploadState.mediaId } : { ok: false, message: uploadState.message },
  ),
}));
vi.mock("@/lib/collections/whatsapp-billing/document-pdf", () => ({
  loadBillingDocumentPdf: vi.fn(async () => ({
    ok: true,
    filename: "RCV_Noor.pdf",
    documentLabel: "Payment request",
    content: Buffer.from("%PDF"),
  })),
}));
vi.mock("@/lib/collections/whatsapp-billing/party-send", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/collections/whatsapp-billing/party-send")>();
  return {
    ...actual,
    sendBillingPartyDocument: vi.fn((args: Parameters<typeof actual.sendBillingPartyDocument>[0]) => {
      if (process.env.SQA_REAL_PARTY_SEND === "1") {
        return actual.sendBillingPartyDocument(args);
      }
      return partySend(args);
    }),
  };
});

import { loadBillingDocumentPdf } from "@/lib/collections/whatsapp-billing/document-pdf";
import { billingDocumentMetadata } from "@/lib/collections/whatsapp-billing/document-metadata";
import { resolveBillingDocument } from "@/lib/collections/whatsapp-billing/resolve-document";
import { billingNoticeType, billingParameterText } from "@/lib/collections/whatsapp-billing/render";
import { KARACHI_CLOCK } from "@/lib/collections/whatsapp-billing/testing/clock";
import { ACTORS, TENANT_A, TENANT_B } from "@/lib/collections/whatsapp-billing/testing/actors";
import { billingTemplate, receivable } from "@/lib/collections/whatsapp-billing/testing/fixtures";
import { manualCycleKey } from "@/lib/collections/whatsapp-billing/schedule";
import { sendWithBackoff } from "@/lib/collections/whatsapp-billing/provider";
import {
  loadBillingApprovedTemplate,
  listBillingTemplateRecords,
  previewBillingBody,
  refreshBillingSelection,
  retryBillingMessage,
  saveBillingTemplateRecord,
  sendBillingReminder,
  sendBillingTestMessage,
  billingLogStats,
  listBillingSelectionWindow,
} from "@/lib/collections/whatsapp-billing/service";
import {
  documentPdfCompanyParam,
  partyDocumentMessageParams,
  WHATSAPP_PARTY_DOCUMENT_BODY,
} from "@/lib/whatsapp/templates";
import {
  sendWhatsAppBillingOne,
  sendWhatsAppBillingTest,
  saveWhatsAppBillingTemplate,
} from "@/actions/whatsapp-billing";
import { isPermissionDenied } from "@/lib/permissions/session-guard";

function source(rel: string) {
  return readFileSync(join(process.cwd(), rel), "utf8");
}

function seedTemplates() {
  memory.rows.whatsAppBillingTemplate.push(
    billingTemplate({ id: "tpl-friendly", name: "Friendly reminder", isDefault: true }),
    billingTemplate({ id: "tpl-overdue", name: "Overdue notice", isDefault: false }),
    billingTemplate({ id: "tpl-final", name: "Final notice", isDefault: false }),
  );
}

function sendInput(receivableId: string, templateId = "tpl-friendly") {
  return {
    tenantId: TENANT_A,
    receivableId,
    templateId,
    cycleKey: manualCycleKey(new Date()),
    trigger: "manual" as const,
    triggeredBy: "Admin",
    createdBy: "user-1",
  };
}

beforeEach(() => {
  memory.reset();
  vi.useFakeTimers();
  vi.setSystemTime(KARACHI_CLOCK.defaultNow);
  partySend.mockClear();
  delete process.env.SQA_REAL_PARTY_SEND;
  delete process.env.WHATSAPP_BILLING_DRY_RUN;
  process.env.WHATSAPP_ENABLED = "true";
  accountState.status = "ready";
  accountState.source = "platform";
  accountState.accessToken = "platform-token";
  accountState.phoneNumberId = "phone-platform";
  uploadState.ok = true;
  metaDefinition.bodyText = "";
  sessionActor.tenantId = TENANT_A;
  sessionActor.keys = ACTORS["U-FULL"].keys;
  seedTemplates();
  memory.rows.receivable.push(receivable("rcv"));
  vi.mocked(loadBillingDocumentPdf).mockReset();
  vi.mocked(loadBillingDocumentPdf).mockImplementation(async () => ({
    ok: true,
    filename: "RCV_Noor.pdf",
    documentLabel: "Payment request",
    content: Buffer.from("%PDF"),
  }));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("WhatsApp Billing SQA CMP / PDF / TPL", () => {
  it("CMP-001 composer loader and review copy are wired to refreshBillingSelection", async () => {
    memory.rows.receivable.push(receivable("rcv-2"));
    const refreshed = await refreshBillingSelection(TENANT_A, ["rcv", "rcv-2"]);
    expect(refreshed).toHaveLength(2);
    const composer = source("src/components/collections/whatsapp-billing/reminder-composer.tsx");
    expect(composer).toContain("Checking selected invoices");
    expect(composer).toContain("loadWhatsAppBillingSelection");
  });

  it("CMP-002 refreshBillingSelection drops ineligible invoices for composer warning", async () => {
    memory.rows.receivable.push(
      receivable("paid", { status: "paid", amountPaid: 5000 }),
      receivable("opt", { doNotMessage: true }),
      receivable("bad", { contactPhone: "12" }),
      receivable("gone", { deletedAt: "2026-10-01T00:00:00.000Z" }),
    );
    memory.rows.collectionInvoice.push({
      id: "bad-inv", tenantId: TENANT_A, receivableId: "bad", invoiceNo: "COL-BAD", status: "final", createdAt: "2026-10-03T00:00:00.000Z", mergedIntoId: null,
    });
    const rows = await refreshBillingSelection(TENANT_A, ["rcv", "paid", "opt", "bad", "gone"]);
    // A row with a bad number stays: the composer collects the number before sending.
    expect(rows.map((row) => row.id).sort()).toEqual(["bad", "rcv"]);
    expect(source("src/components/collections/whatsapp-billing/reminder-composer.tsx")).toMatch(
      /no longer eligible and \{removed === 1 \? "was" : "were"\} removed/,
    );
  });

  it("CMP-003 empty refresh shows no eligible state copy in composer", async () => {
    memory.rows.receivable[0]!.status = "paid";
    memory.rows.receivable[0]!.amountPaid = 5000;
    const rows = await refreshBillingSelection(TENANT_A, ["rcv"]);
    expect(rows).toHaveLength(0);
    expect(source("src/components/collections/whatsapp-billing/reminder-composer.tsx")).toContain(
      "No eligible invoices remain",
    );
  });

  it("CMP-004 composer Try again re-runs selection without a preview request", () => {
    const composer = source("src/components/collections/whatsapp-billing/reminder-composer.tsx");
    expect(composer).toContain("Try again");
    expect(composer).toContain("loadWhatsAppBillingSelection");
    expect(composer).toContain("setReload");
    expect(composer).toContain("composeReminderPreview");
    expect(composer).not.toContain("previewWhatsAppBilling");
    expect(composer).toMatch(/submitDisabled=\{!contactsReady \|\| !rows\.length/);
  });

  it("CMP-005 refreshBillingSelection rejects more than 1,000 ids", async () => {
    const ids = Array.from({ length: 1001 }, (_, i) => `id-${i}`);
    await expect(refreshBillingSelection(TENANT_A, ids)).rejects.toThrow(/1,000/);
  });

  it("CMP-006 previewBillingBody returns first recipient filename without PDF bytes", async () => {
    memory.rows.collectionInvoice.push({
      id: "inv-1",
      tenantId: TENANT_A,
      receivableId: "rcv",
      invoiceNo: "COL-9001",
      status: "final",
      mergedIntoId: null,
      createdAt: "2026-10-01T00:00:00.000Z",
    });
    const preview = await previewBillingBody(TENANT_A, "rcv", "tpl-friendly");
    expect(preview.documentFileName).toBe("Collection_invoice_COL-9001_Noor_Solutions.pdf");
    expect(preview.body.length).toBeGreaterThan(10);
    expect(vi.mocked(loadBillingDocumentPdf)).not.toHaveBeenCalled();
  });

  it("CMP-007 composer shows the preview without waiting on a preview request", () => {
    const composer = source("src/components/collections/whatsapp-billing/reminder-composer.tsx");
    expect(composer).toContain("composeReminderPreview");
    expect(composer).not.toContain("previewLoading");
    expect(composer).not.toContain("invoiceTemplatesLoading ||");
    expect(composer).toMatch(/submitDisabled=\{!contactsReady \|\| !rows.length \|\| !preview/);
  });

  it("CMP-008 review summary uses refreshed row count and balances", async () => {
    memory.rows.receivable.push(receivable("rcv-b", { amountTotal: 2500, amountPaid: 500 }));
    const rows = await refreshBillingSelection(TENANT_A, ["rcv", "rcv-b"]);
    const total = rows.reduce((sum, row) => sum + row.balance, 0);
    expect(rows).toHaveLength(2);
    expect(total).toBe(7000);
    expect(source("src/components/collections/whatsapp-billing/reminder-composer.tsx")).toContain(
      "Send ${rows.length.toLocaleString",
    );
  });

  it("CMP-009 unsaved recipient numbers keep Send disabled via contactsReady", () => {
    const recipient = source("src/components/collections/whatsapp-billing/recipient-numbers.tsx");
    expect(recipient).toContain("Save recipient numbers to enable sending");
    const composer = source("src/components/collections/whatsapp-billing/reminder-composer.tsx");
    expect(composer).toContain("contactsReady");
  });

  it("CMP-010 composer sendLock blocks duplicate batch submission", () => {
    const composer = source("src/components/collections/whatsapp-billing/reminder-composer.tsx");
    expect(composer).toContain("sendLock.current = true");
    expect(composer).toMatch(/if \(!contactsReady \|\| sendLock.current/);
  });

  it("CMP-011 parallel sendBillingReminder shares one provider post", async () => {
    const input = sendInput("rcv");
    const results = await Promise.all([sendBillingReminder(input), sendBillingReminder(input)]);
    expect(results.map((r) => r.status).sort()).toEqual(["sent", "skipped"]);
    expect(partySend).toHaveBeenCalledTimes(1);
  });

  it("CMP-012 sendWhatsAppBillingOne ignores forged manual cycleKey", async () => {
    const expected = manualCycleKey(new Date());
    await sendWhatsAppBillingOne({
      receivableId: "rcv",
      templateId: "tpl-friendly",
      cycleKey: "manual:2099-01-01",
    });
    expect(memory.rows.whatsAppBillingMessage[0]?.cycleKey).toBe(expected);
  });

  it("CMP-013 second send same Karachi day is skipped", async () => {
    const input = sendInput("rcv");
    expect((await sendBillingReminder(input)).status).toBe("sent");
    expect((await sendBillingReminder(input)).status).toBe("skipped");
    expect(partySend).toHaveBeenCalledTimes(1);
  });

  it("CMP-014 new manual cycle after yesterday allows another send", async () => {
    const yesterday = manualCycleKey(KARACHI_CLOCK.endOfOct22);
    memory.rows.whatsAppBillingMessage.push({
      id: "old",
      tenantId: TENANT_A,
      receivableId: "rcv",
      cycleKey: yesterday,
      status: "sent",
      providerMessageId: "wamid.old",
      templateId: "tpl-friendly",
      phone: "923001234567",
      createdAt: "2026-10-22T10:00:00.000Z",
    });
    const result = await sendBillingReminder(sendInput("rcv"));
    expect(result.status).toBe("sent");
    expect(partySend).toHaveBeenCalledTimes(1);
  });

  it("CMP-015 paid receivable after queue is skipped without Meta", async () => {
    const input = sendInput("rcv");
    vi.mocked(loadBillingDocumentPdf).mockImplementationOnce(async () => {
      memory.rows.receivable[0]!.status = "paid";
      memory.rows.receivable[0]!.amountPaid = 5000;
      return { ok: true, filename: "x.pdf", documentLabel: "Payment request", content: Buffer.from("p") };
    });
    const result = await sendBillingReminder(input);
    expect(result).toMatchObject({ status: "skipped", error: "This invoice is closed." });
    expect(partySend).not.toHaveBeenCalled();
  });

  it("CMP-016 zero balance after queue skips with nothing left to collect", async () => {
    vi.mocked(loadBillingDocumentPdf).mockImplementationOnce(async () => {
      memory.rows.receivable[0]!.amountPaid = 5000;
      return { ok: true, filename: "x.pdf", documentLabel: "Payment request", content: Buffer.from("p") };
    });
    const result = await sendBillingReminder(sendInput("rcv"));
    expect(result).toMatchObject({ status: "skipped", error: "Nothing left to collect." });
    expect(partySend).not.toHaveBeenCalled();
  });

  it("CMP-017 opt-out after queue skips without party send", async () => {
    vi.mocked(loadBillingDocumentPdf).mockImplementationOnce(async () => {
      memory.rows.receivable[0]!.doNotMessage = true;
      return { ok: true, filename: "x.pdf", documentLabel: "Payment request", content: Buffer.from("p") };
    });
    const result = await sendBillingReminder(sendInput("rcv"));
    expect(result).toMatchObject({ status: "skipped", error: "This party opted out." });
    expect(partySend).not.toHaveBeenCalled();
  });

  it("CMP-018 unapproved template name fails without Meta", async () => {
    memory.rows.whatsAppBillingTemplate.push({
      id: "tpl-bad",
      tenantId: TENANT_A,
      name: "Document notice",
      metaTemplateName: "erp_party_document",
      isDefault: false,
    });
    const result = await sendBillingReminder(sendInput("rcv", "tpl-bad"));
    expect(result.status).toBe("failed");
    expect(partySend).not.toHaveBeenCalled();
  });

  it("CMP-019 missing template id fails with choose template message", async () => {
    const result = await sendBillingReminder(sendInput("rcv", "missing-template"));
    expect(result).toMatchObject({ status: "failed", error: "Choose a message template." });
    expect(partySend).not.toHaveBeenCalled();
  });

  it("CMP-020 PDF failure marks queued row failed and continues batch", async () => {
    memory.rows.receivable.push(receivable("rcv-ok"));
    vi.mocked(loadBillingDocumentPdf).mockImplementation(async (args) => {
      if (args.receivableId === "rcv") {
        return { ok: false, error: "Could not generate the payment request PDF." };
      }
      return { ok: true, filename: "ok.pdf", documentLabel: "Payment request", content: Buffer.from("p") };
    });
    const first = await sendBillingReminder(sendInput("rcv"));
    const second = await sendBillingReminder(sendInput("rcv-ok"));
    expect(first.status).toBe("failed");
    expect(second.status).toBe("sent");
    expect(memory.rows.whatsAppBillingMessage.find((m) => m.receivableId === "rcv")?.status).toBe("failed");
    expect(partySend).toHaveBeenCalledTimes(1);
  });

  it("CMP-021 CMP-022 batch tallies sent skipped and failed outcomes", async () => {
    memory.rows.receivable.push(
      receivable("skip-paid", { status: "paid", amountPaid: 5000 }),
      receivable("skip-phone", { contactPhone: "bad" }),
      receivable("fail-pdf", { referenceNo: "RCV-fail" }),
    );
    vi.mocked(loadBillingDocumentPdf).mockImplementation(async (args) => {
      if (args.receivableId === "fail-pdf") return { ok: false, error: "PDF down" };
      return { ok: true, filename: "ok.pdf", documentLabel: "Payment request", content: Buffer.from("p") };
    });
    const ids = ["rcv", "skip-paid", "skip-phone", "fail-pdf", "missing"];
    const outcomes: string[] = [];
    for (const id of ids) {
      if (id === "missing") continue;
      const result = await sendBillingReminder(sendInput(id));
      outcomes.push(result.status);
    }
    expect(outcomes.sort()).toEqual(["failed", "sent", "skipped", "skipped"]);
    expect(partySend).toHaveBeenCalledTimes(1);
  });

  it("CMP-023 CMP-024 navigation guard blocks leaving during sending", () => {
    const composer = source("src/components/collections/whatsapp-billing/reminder-composer.tsx");
    expect(composer).toContain("useInvoiceNavigationGuard");
    expect(composer).toContain("Reminders are still sending. Leaving may interrupt the remaining invoices.");
    expect(composer).toMatch(/busy=\{busy\}/);
  });

  it("CMP-025 CMP-026 CMP-027 results footer routes history and clears selection on sent", () => {
    const composer = source("src/components/collections/whatsapp-billing/reminder-composer.tsx");
    expect(composer).toContain("Review failed messages");
    expect(composer).toContain("View delivery history");
    expect(composer).toContain("onSent");
    const workspace = source("src/components/collections/whatsapp-billing-workspace.tsx");
    expect(workspace).toContain("clearSelection");
  });

  it("CMP-028 selection window caps manual audience at 1,000 rows", async () => {
    memory.rows.receivable = Array.from({ length: 1005 }, (_, i) => receivable(`bulk-${i}`));
    const window = await listBillingSelectionWindow(TENANT_A, {}, { kind: "all" });
    expect(window.rows).toHaveLength(1000);
    expect(window.capped).toBe(true);
  });

  it("PDF-001 collection invoice metadata flows to party send filename", async () => {
    memory.rows.collectionInvoice.push({
      id: "inv-a",
      tenantId: TENANT_A,
      receivableId: "rcv",
      invoiceNo: "COL-42",
      status: "final",
      mergedIntoId: null,
      createdAt: "2026-10-02T00:00:00.000Z",
    });
    await sendBillingReminder(sendInput("rcv"));
    expect(partySend.mock.calls[0]?.[0]?.values?.documentNumber).toBe("COL-42");
    expect(vi.mocked(loadBillingDocumentPdf)).toHaveBeenCalledWith(
      expect.objectContaining({ documentNumber: "COL-42" }),
    );
  });

  it("PDF-002 a missing collection invoice is not sent", async () => {
    memory.requireExplicitInvoices = true;
    const preview = await previewBillingBody(TENANT_A, "rcv", "tpl-friendly");
    expect(preview.documentLabel).toBe("Payment request");
    expect(preview.documentFileName).toBe("Payment_request_RCV-rcv_Noor_Solutions.pdf");
    const result = await sendBillingReminder(sendInput("rcv"));
    expect(result).toMatchObject({ status: "skipped", error: "Generate the collection invoice on Pending Cash List first." });
    expect(partySend).not.toHaveBeenCalled();
  });

  it("PDF-003 collection invoice load failure returns controlled error", async () => {
    vi.mocked(loadBillingDocumentPdf).mockResolvedValueOnce({
      ok: false,
      error: "Could not load the collection invoice.",
    });
    const result = await sendBillingReminder(sendInput("rcv"));
    expect(result.status).toBe("failed");
    expect(partySend).not.toHaveBeenCalled();
  });

  it("PDF-004 chromium PDF failure does not call provider", async () => {
    vi.mocked(loadBillingDocumentPdf).mockResolvedValueOnce({
      ok: false,
      error: "Could not generate the payment request PDF.",
    });
    const result = await sendBillingReminder(sendInput("rcv"));
    expect(result.status).toBe("failed");
    expect(partySend).not.toHaveBeenCalled();
  });

  it("PDF-005 billing PDF path uses server print data without session cookies", () => {
    const pdfSource = source("src/lib/collections/whatsapp-billing/document-pdf.ts");
    expect(pdfSource).toContain("loadCollectionInvoicePrintData");
    expect(pdfSource).toMatch(/No session cookie/i);
  });

  it("PDF-006 resolveBillingDocument never crosses tenant collection invoices", async () => {
    memory.rows.collectionInvoice.push(
      {
        id: "a-inv",
        tenantId: TENANT_A,
        receivableId: "rcv",
        invoiceNo: "SHARED-1",
        status: "final",
        mergedIntoId: null,
        createdAt: "2026-10-01T00:00:00.000Z",
      },
      {
        id: "b-inv",
        tenantId: TENANT_B,
        receivableId: "other",
        invoiceNo: "SHARED-1",
        status: "final",
        mergedIntoId: null,
        createdAt: "2026-10-03T00:00:00.000Z",
      },
    );
    const docA = await resolveBillingDocument(TENANT_A, "rcv", "RCV-rcv", "Noor");
    const docB = await resolveBillingDocument(TENANT_B, "other", "RCV-other", "Noor");
    expect(docA.invoiceId).toBe("a-inv");
    expect(docB.invoiceId).toBe("b-inv");
  });

  it("PDF-007 send uses fresh receivable balance not stale preview", async () => {
    await previewBillingBody(TENANT_A, "rcv", "tpl-friendly");
    memory.rows.receivable[0]!.amountPaid = 1000;
    await sendBillingReminder(sendInput("rcv"));
    expect(partySend.mock.calls[0]?.[0]?.values?.balanceAmount).toMatch(/4,000/);
  });

  it("PDF-008 long unicode party name is capped for parameters and filename", async () => {
    const longName = `${"ا".repeat(90)} / punct!`;
    memory.rows.receivable[0]!.partyName = longName;
    memory.rows.receivable[0]!.referenceNo = "INV-".padEnd(60, "9");
    const meta = billingDocumentMetadata(memory.rows.receivable[0]!.referenceNo as string, longName, []);
    expect(meta.filename.length).toBeLessThan(90);
    const params = partyDocumentMessageParams({
      partyName: longName,
      partyKind: "customer",
      noticeType: "Friendly reminder",
      documentLabel: "Payment request",
      documentNumber: memory.rows.receivable[0]!.referenceNo as string,
      documentDate: "Not available",
      companyName: "Amekit Sales and Collect",
      totalAmount: "PKR 1",
      dueDate: "Not available",
      balanceAmount: "PKR 1",
    });
    expect(params.party.length).toBeLessThanOrEqual(100);
    expect(params.number.length).toBeLessThanOrEqual(40);
  });

  it("PDF-009 empty party uses Customer fallback and company us for send params", async () => {
    memory.rows.receivable[0]!.partyName = "";
    sessionActor.tenantId = "tenant-empty";
    await sendBillingReminder({
      ...sendInput("rcv"),
      tenantId: "tenant-empty",
    });
    const params = partyDocumentMessageParams({
      partyName: "",
      partyKind: "customer",
      noticeType: "Friendly reminder",
      documentLabel: "Payment request",
      documentNumber: "RCV-rcv",
      documentDate: "Not available",
      companyName: "us",
      totalAmount: "PKR 5,000",
      dueDate: "Not available",
      balanceAmount: "PKR 5,000",
    });
    expect(params.party).toBe("Customer");
    expect(source("src/components/collections/whatsapp-billing/templates-panel.tsx")).toContain('companyName || "Amekit Sales and Collect"');
  });

  it("PDF-010 trims trailing period from company parameter", () => {
    expect(documentPdfCompanyParam("Amekit Sales and Collect Traders.")).toBe("Amekit Sales and Collect Traders");
  });

  it("PDF-011 missing dates render Not available in preview body", async () => {
    memory.rows.receivable[0]!.invoiceDate = null;
    memory.rows.receivable[0]!.dueDate = null;
    const preview = await previewBillingBody(TENANT_A, "rcv", "tpl-friendly");
    expect(preview.body).toContain("Not available");
  });

  it("PDF-012 approved notices map to exact Meta notice_type strings", async () => {
    const cases = [
      ["rcv-a", "tpl-friendly", "Friendly reminder", "Friendly reminder"],
      ["rcv-b", "tpl-overdue", "Overdue notice", "Overdue notice"],
      ["rcv-c", "tpl-final", "First Notice", "First Notice"],
    ] as const;
    for (const [receivableId, templateId, name, notice] of cases) {
      memory.rows.receivable.push(receivable(receivableId));
      partySend.mockClear();
      await sendBillingReminder(sendInput(receivableId, templateId));
      const call = partySend.mock.calls[0]?.[0] as { templateName?: string; values?: { noticeType?: string } } | undefined;
      expect(call?.values?.noticeType).toBe(notice);
      expect(call?.templateName).toBe(
        notice === "First Notice" ? "erp_party_document_first_notice" : "erp_party_document",
      );
      expect(billingNoticeType(name)).toBe(notice);
    }
  });

  it("PDF-014 long non-ASCII filename segment is sanitized to 40 chars", () => {
    const party = "ü".repeat(80);
    const meta = billingDocumentMetadata("RCV-1", party, []);
    expect(meta.filename.endsWith(".pdf")).toBe(true);
    expect(meta.filename.split("_")[1]?.replace(".pdf", "").length).toBeLessThanOrEqual(40);
  });

  it("PDF-015 decimal balances format without NaN", async () => {
    memory.rows.receivable[0]!.amountTotal = 5000.55;
    memory.rows.receivable[0]!.amountPaid = 2500.25;
    const preview = await previewBillingBody(TENANT_A, "rcv", "tpl-friendly");
    expect(preview.body).toMatch(/Rs/);
    expect(preview.body).not.toMatch(/NaN|Infinity/);
  });

  it("PDF-016 live Meta body substitutes named parameters only", async () => {
    metaDefinition.bodyText =
      "Hello {{party_name}} for {{notice_type}} {{document_number}} from {{company_name}} total {{total_amount}}.";
    accountState.source = "own";
    const approved = await loadBillingApprovedTemplate(TENANT_A);
    expect(approved.body).toContain("{{party_name}}");
    const preview = await previewBillingBody(TENANT_A, "rcv", "tpl-friendly");
    expect(preview.body).not.toContain("{{party_name}}");
    expect(preview.body).toContain("Noor Solutions");
  });

  it("PDF-017 not-ready account falls back to WHATSAPP_PARTY_DOCUMENT_BODY", async () => {
    accountState.status = "unavailable";
    const approved = await loadBillingApprovedTemplate(TENANT_A);
    expect(approved.body).toBe(WHATSAPP_PARTY_DOCUMENT_BODY);
  });

  it("PDF-018 newline and control characters collapse to single-line parameters", () => {
    const params = partyDocumentMessageParams({
      partyName: "Noor\n\r\tLtd",
      partyKind: "customer",
      noticeType: "Friendly reminder",
      documentLabel: "Payment request",
      documentNumber: "RCV-1",
      documentDate: "Not available",
      companyName: "Co",
      totalAmount: "PKR 1",
      dueDate: "Not available",
      balanceAmount: "PKR 1",
    });
    expect(params.party).toBe("Noor Ltd");
    expect(billingParameterText("a\nb")).toBe("a b");
  });

  it("PDF-019 own account not ready fails manual test and retry without platform fallback", async () => {
    accountState.status = "unavailable";
    process.env.SQA_REAL_PARTY_SEND = "1";
    process.env.WHATSAPP_BILLING_DRY_RUN = "false";
    const manual = await sendBillingReminder(sendInput("rcv"));
    expect(manual.status).toBe("failed");
    const test = await sendBillingTestMessage({
      tenantId: TENANT_A,
      templateId: "tpl-friendly",
      phone: "03001234567",
      actor: "Admin",
      createdBy: "u1",
    });
    expect(test.status).toBe("failed");
    memory.rows.whatsAppBillingMessage.push({
      id: "fail-msg",
      tenantId: TENANT_A,
      receivableId: "rcv",
      status: "failed",
      templateId: "tpl-friendly",
      cycleKey: manualCycleKey(new Date()),
      phone: "923001234567",
    });
    const retry = await retryBillingMessage(TENANT_A, "fail-msg", "Admin", "u1");
    expect(retry.status).toBe("failed");
    expect(String(retry.error)).not.toMatch(/platform-token|WHATSAPP_ACCESS_TOKEN/i);
  });

  it("PDF-020 own ready account uses own token on real party send path", async () => {
    accountState.source = "own";
    accountState.accessToken = "own-secret-token";
    accountState.phoneNumberId = "own-phone";
    process.env.SQA_REAL_PARTY_SEND = "1";
    const fetchImpl = vi.fn(async (_url?: unknown, init?: { headers?: Record<string, string> }) => {
      void init;
      return new Response(JSON.stringify({ messages: [{ id: "wamid.own" }] }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchImpl);
    await sendBillingReminder(sendInput("rcv"));
    const messageCall = fetchImpl.mock.calls.find((call) => String(call[0]).includes("/messages"));
    expect(messageCall?.[1]?.headers).toMatchObject({ Authorization: "Bearer own-secret-token" });
    expect(String(messageCall?.[0])).toContain("/own-phone/");
    vi.unstubAllGlobals();
  });

  it("PDF-021 platform account uses platform credentials on send", async () => {
    accountState.source = "platform";
    accountState.accessToken = "platform-secret";
    accountState.phoneNumberId = "platform-phone";
    process.env.SQA_REAL_PARTY_SEND = "1";
    const fetchImpl = vi.fn(async (_url?: unknown, init?: { headers?: Record<string, string> }) => {
      void init;
      return new Response(JSON.stringify({ messages: [{ id: "wamid.platform" }] }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchImpl);
    await sendBillingReminder(sendInput("rcv"));
    const messageCall = fetchImpl.mock.calls.find((call) => String(call[0]).includes("/messages"));
    expect(messageCall?.[1]?.headers).toMatchObject({ Authorization: "Bearer platform-secret" });
    vi.unstubAllGlobals();
  });

  it("PDF-022 dry-run marks sent with dryrun id and skips party transport mock", async () => {
    process.env.WHATSAPP_BILLING_DRY_RUN = "true";
    process.env.SQA_REAL_PARTY_SEND = "1";
    const result = await sendBillingReminder(sendInput("rcv"));
    expect(result.status).toBe("sent");
    expect(memory.rows.whatsAppBillingMessage[0]?.providerMessageId).toMatch(/^dryrun_/);
    expect(partySend).not.toHaveBeenCalled();
    const dup = await sendBillingReminder(sendInput("rcv"));
    expect(dup.status).toBe("skipped");
  });

  it("PDF-024 upload failure fails without template post", async () => {
    uploadState.ok = false;
    process.env.SQA_REAL_PARTY_SEND = "1";
    const fetchImpl = vi.fn();
    vi.stubGlobal("fetch", fetchImpl);
    const result = await sendBillingReminder(sendInput("rcv"));
    expect(result.status).toBe("failed");
    expect(fetchImpl).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("PDF-025 sendWithBackoff retries 429 twice then succeeds with backoff delays", async () => {
    let calls = 0;
    const sleep = vi.fn(async (_ms?: number) => undefined);
    const resultPromise = sendWithBackoff(async () => {
      calls += 1;
      if (calls < 3) return { ok: false, error: "rate", retryable: true };
      return { ok: true, providerMessageId: "wamid.ok" };
    }, { sleep });
    await vi.runAllTimersAsync();
    const result = await resultPromise;
    expect(calls).toBe(3);
    expect(sleep).toHaveBeenCalledTimes(2);
    expect(sleep.mock.calls.map((call) => call[0])).toEqual([400, 800]);
    expect(result).toMatchObject({ ok: true });
  });

  it("PDF-026 permanent 400 error does not retry", async () => {
    let calls = 0;
    const result = await sendWithBackoff(async () => {
      calls += 1;
      return { ok: false, error: "bad request", retryable: false };
    });
    expect(calls).toBe(1);
    expect(result.ok).toBe(false);
  });

  it("PDF-027 retryable provider errors attempt up to three times", async () => {
    let calls = 0;
    const result = await sendWithBackoff(async () => {
      calls += 1;
      return { ok: false, error: "server", retryable: true };
    }, { sleep: async () => undefined });
    expect(calls).toBe(3);
    expect(result.ok).toBe(false);
  });

  it("PDF-029 stored Meta errors are truncated and secrets redacted", async () => {
    partySend.mockResolvedValueOnce({
      ok: false,
      error: `Bearer sekret-${"x".repeat(400)} password=hidden`,
      retryable: false,
    });
    await sendBillingReminder(sendInput("rcv"));
    const stored = String(memory.rows.whatsAppBillingMessage[0]?.error ?? "");
    expect(stored.length).toBeLessThanOrEqual(300);
    expect(stored).toMatch(/\[redacted\]/i);
    expect(stored).not.toContain("sekret-");
  });

  it("TPL-001 ensureDefaultBillingTemplates seeds four notices with one default", async () => {
    memory.rows.whatsAppBillingTemplate.length = 0;
    const rows = await listBillingTemplateRecords(TENANT_A);
    expect(rows.map((row) => row.name)).toEqual(["First Notice", "Friendly reminder", "Overdue notice", "Invoice PDF"]);
    expect(rows.filter((row) => row.isDefault)).toHaveLength(1);
  });

  it("TPL-002 templates panel exposes aria-pressed selection state", () => {
    const panel = source("src/components/collections/whatsapp-billing/templates-panel.tsx");
    expect(panel).toContain("aria-pressed");
    expect(panel).toContain("Read-only message preview");
    expect(panel).toContain("erp_document_pdf");
    expect(panel).toContain("documentPdfTemplatePreviewBody");
  });

  it("TPL-003 fallback approved body path when Meta template cannot load", async () => {
    accountState.status = "unavailable";
    const body = (await loadBillingApprovedTemplate(TENANT_A)).body;
    expect(body).toBe(WHATSAPP_PARTY_DOCUMENT_BODY);
    expect(source("src/components/collections/whatsapp-billing/templates-panel.tsx")).toContain("Sample invoice");
  });

  it("TPL-004 view-only users hide Use notice and Send test controls", () => {
    const panel = source("src/components/collections/whatsapp-billing/templates-panel.tsx");
    expect(panel).toContain("canSend ?");
    expect(panel).toContain("canUse ?");
  });

  it("TPL-005 TPL-006 TPL-007 workspace useNotice routes queue composer or toast", () => {
    const workspace = source("src/components/collections/whatsapp-billing-workspace.tsx");
    expect(workspace).toContain("setComposing(true)");
    expect(workspace).toContain("Notice selected. Choose invoices in the queue to continue.");
    expect(workspace).toMatch(/canSend \|\| canAutomate/);
  });

  it("TPL-010 sendWhatsAppBillingTest denies view-only users", async () => {
    sessionActor.keys = ACTORS["U-VIEW"].keys;
    await expect(sendWhatsAppBillingTest("tpl-friendly", "03001234567")).rejects.toSatisfy(isPermissionDenied);
    expect(memory.rows.whatsAppBillingMessage.filter((m) => m.trigger === "test")).toHaveLength(0);
  });

  it("TPL-011 test send stores sample row with null receivable and test cycle", async () => {
    const result = await sendBillingTestMessage({
      tenantId: TENANT_A,
      templateId: "tpl-friendly",
      phone: "03001234567",
      actor: "Admin",
      createdBy: "u1",
    });
    expect(result.status).toBe("sent");
    const row = memory.rows.whatsAppBillingMessage[0];
    expect(row).toMatchObject({
      receivableId: null,
      partyName: "Test",
      invoiceNo: "TEST",
      trigger: "test",
      balanceAmount: 0,
    });
    expect(String(row?.cycleKey)).toMatch(/^test:/);
    expect(memory.rows.auditEvent.some((e) => e.action === "test_send")).toBe(true);
  });

  it("TPL-012 invalid test phone rejects without provider call", async () => {
    const direct = await sendBillingTestMessage({
      tenantId: TENANT_A,
      templateId: "tpl-friendly",
      phone: "",
      actor: "Admin",
      createdBy: "u1",
    });
    expect(direct.status).toBe("failed");
    await expect(sendWhatsAppBillingTest("tpl-friendly", "bad")).resolves.toMatchObject({ status: "failed" });
    expect(partySend).not.toHaveBeenCalled();
  });

  it("TPL-013 test drawer preview shows sample filename and notice dropdown", () => {
    const dialog = source("src/components/collections/whatsapp-billing/contact-dialogs.tsx");
    expect(dialog).toContain("RCV-2026-0001_sample.pdf");
    expect(dialog).toContain('aria-label="Test notice"');
  });

  it("TPL-015 test send does not consume customer manual cycle", async () => {
    const cycle = manualCycleKey(new Date());
    await sendBillingTestMessage({
      tenantId: TENANT_A,
      templateId: "tpl-friendly",
      phone: "03001234567",
      actor: "Admin",
      createdBy: "u1",
    });
    const manual = await sendBillingReminder({ ...sendInput("rcv"), cycleKey: cycle });
    expect(manual.status).toBe("sent");
    expect(memory.rows.whatsAppBillingMessage.filter((m) => m.receivableId === "rcv")).toHaveLength(1);
  });

  it("TPL-016 test sends count in metrics but not amount reminded", async () => {
    await sendBillingTestMessage({
      tenantId: TENANT_A,
      templateId: "tpl-friendly",
      phone: "03001234567",
      actor: "Admin",
      createdBy: "u1",
    });
    const stats = await billingLogStats(TENANT_A, {});
    expect(stats.summary.sent + stats.summary.delivered + stats.summary.read).toBe(1);
    expect(stats.summary.amountReminded).toBe(0);
  });

  it("TPL-018 failed test retry reuses log row and sample PDF path", async () => {
    memory.rows.whatsAppBillingMessage.push({
      id: "test-fail",
      tenantId: TENANT_A,
      receivableId: null,
      status: "failed",
      templateId: "tpl-final",
      cycleKey: "test:fixed",
      phone: "923001234567",
      error: "down",
    });
    const result = await retryBillingMessage(TENANT_A, "test-fail", "Admin", "u1");
    expect(result.status).toBe("sent");
    expect(memory.rows.whatsAppBillingMessage).toHaveLength(1);
    expect(partySend.mock.calls.at(-1)?.[0]?.filename).toBe("RCV-2026-0001_sample.pdf");
  });

  it("TPL-019 saveWhatsAppBillingTemplate rejects send-only users", async () => {
    sessionActor.keys = ACTORS["U-SEND"].keys;
    await expect(
      saveWhatsAppBillingTemplate({
        name: "Friendly reminder",
        metaTemplateName: "erp_party_document",
        language: "en",
        body: "Hello",
        variableKeys: [],
        paymentInstructions: "",
        isDefault: false,
      }),
    ).rejects.toSatisfy(isPermissionDenied);
  });

  it("TPL-020 arbitrary saved notice still cannot be sent through billing", async () => {
    await saveBillingTemplateRecord(TENANT_A, {
      name: "Broken fourth notice",
      metaTemplateName: "erp_party_document",
      language: "en",
      body: "Hello {party_name}",
      variableKeys: ["party_name"],
      paymentInstructions: "",
      isDefault: false,
    });
    const rogue = memory.rows.whatsAppBillingTemplate.find((t) => t.name === "Broken fourth notice");
    const result = await sendBillingReminder(sendInput("rcv", String(rogue?.id)));
    expect(result.status).toBe("failed");
    expect(partySend).not.toHaveBeenCalled();
  });
});
