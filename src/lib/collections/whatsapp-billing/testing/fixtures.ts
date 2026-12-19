import { TENANT_A } from "@/lib/collections/whatsapp-billing/testing/actors";

export function receivable(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    tenantId: TENANT_A,
    referenceNo: `RCV-${id}`,
    partyName: "Noor Solutions",
    partyType: "company",
    status: "pending",
    amountTotal: 5000,
    amountPaid: 0,
    contactPhone: "03001234567",
    doNotMessage: false,
    deletedAt: null,
    dueDate: "2026-09-25",
    invoiceDate: "2026-09-01",
    ...overrides,
  };
}

export function billingTemplate(overrides: Record<string, unknown> = {}) {
  return {
    id: "tpl-friendly",
    tenantId: TENANT_A,
    name: "Friendly reminder",
    metaTemplateName: "erp_party_document",
    body: "",
    variableKeys: "[]",
    isDefault: true,
    ...overrides,
  };
}
