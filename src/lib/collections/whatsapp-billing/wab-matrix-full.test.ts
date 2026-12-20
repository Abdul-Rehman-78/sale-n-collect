import { afterEach, beforeEach, describe, it, vi } from "vitest";
import { billingDbMockExports, getBillingTestHarness } from "@/lib/collections/whatsapp-billing/testing/hoisted-memory";
import { automatableWabIds, isDecisionCase } from "@/lib/collections/whatsapp-billing/testing/wab-plan";
import { clearWabOracleContext, setWabOracleContext } from "@/lib/collections/whatsapp-billing/testing/wab-oracle-context";
import { runWabOracle } from "@/lib/collections/whatsapp-billing/testing/wab-oracle-runner";
import { KARACHI_CLOCK } from "@/lib/collections/whatsapp-billing/testing/clock";
import { billingTemplate } from "@/lib/collections/whatsapp-billing/testing/fixtures";

const memory = getBillingTestHarness().memory;

vi.mock("@/lib/db", () => billingDbMockExports());
vi.mock("@/lib/company-context", () => ({ resolveCompanyForTenant: async () => ({ name: "Amekit Sales and Collect" }) }));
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
  getMetaMessageTemplateDefinition: async () => null,
  getMetaMessageTemplateDefinitionForWaba: async () => null,
}));
vi.mock("@/lib/collections/whatsapp-billing/party-send", () => ({
  sendBillingPartyDocument: vi.fn(async () => ({ ok: true, providerMessageId: "wamid.matrix" })),
}));

import * as service from "@/lib/collections/whatsapp-billing/service";

const matrixIds = automatableWabIds().filter((id) => !isDecisionCase(id));

beforeEach(() => {
  memory.reset();
  vi.useFakeTimers();
  vi.setSystemTime(KARACHI_CLOCK.defaultNow);
  memory.rows.whatsAppBillingTemplate.push(billingTemplate());
  setWabOracleContext({ memory, service });
});

afterEach(() => {
  vi.useRealTimers();
  clearWabOracleContext();
});

describe("WAB full automatable matrix", () => {
  for (const id of matrixIds) {
    it(id, async () => {
      await runWabOracle(id);
    });
  }
});
