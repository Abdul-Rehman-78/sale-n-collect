import { describe, expect, it } from "vitest";
import {
  applyClientEmailBillingView,
  applyClientWhatsAppBillingView,
} from "@/lib/collections/client-billing-search";
import { defaultBillingFilters } from "@/lib/collections/whatsapp-billing/filters";
import type { BillingListResult, BillingRow } from "@/lib/collections/whatsapp-billing/types";
import type { EmailBillingListResult, EmailBillingRow } from "@/lib/collections/email-billing/types";

function makeWhatsAppRow(overrides: Partial<BillingRow> & { id: string }): BillingRow {
  return {
    id: overrides.id,
    invoiceNo: overrides.invoiceNo ?? `INV-${overrides.id}`,
    partyName: overrides.partyName ?? "Acme Corp",
    partyType: "company",
    partyTypeLabel: "Company",
    phone: overrides.phone ?? "+923001234567",
    phoneOk: overrides.phoneOk ?? true,
    phoneProblem: overrides.phoneProblem ?? null,
    doNotMessage: overrides.doNotMessage ?? false,
    selectable: overrides.selectable ?? true,
    invoiceDate: overrides.invoiceDate ?? "2026-10-01",
    dueDate: overrides.dueDate ?? "2026-10-15",
    hasCollectionInvoice: true,
    amount: overrides.amount ?? 10000,
    paid: 0,
    balance: overrides.balance ?? 10000,
    ageDays: overrides.ageDays ?? 10,
    dueOffsetDays: overrides.dueOffsetDays ?? 10,
    receivableStatus: overrides.receivableStatus ?? "invoice_generated",
    receivableStatusLabel: overrides.receivableStatusLabel ?? "Invoice Ready",
    whatsappStatus: "not_sent",
    lastSentAt: overrides.lastSentAt ?? null,
  };
}

function makeEmailRow(overrides: Partial<EmailBillingRow> & { id: string }): EmailBillingRow {
  return {
    id: overrides.id,
    invoiceNo: overrides.invoiceNo ?? `INV-${overrides.id}`,
    partyName: overrides.partyName ?? "Acme Corp",
    partyType: "company",
    partyTypeLabel: "Company",
    email: overrides.email ?? "billing@acme.test",
    emailOk: overrides.emailOk ?? true,
    doNotMessage: overrides.doNotMessage ?? false,
    selectable: overrides.selectable ?? true,
    invoiceDate: overrides.invoiceDate ?? "2026-10-01",
    dueDate: overrides.dueDate ?? "2026-10-15",
    hasCollectionInvoice: true,
    amount: overrides.amount ?? 10000,
    paid: 0,
    balance: overrides.balance ?? 10000,
    ageDays: overrides.ageDays ?? 10,
    dueOffsetDays: overrides.dueOffsetDays ?? 10,
    receivableStatus: overrides.receivableStatus ?? "invoice_generated",
    receivableStatusLabel: overrides.receivableStatusLabel ?? "Invoice Ready",
    emailStatus: "not_sent",
    lastSentAt: overrides.lastSentAt ?? null,
  };
}

describe("client-billing-search", () => {
  it("filters, sorts, summarizes, and paginates WhatsApp rows in memory", () => {
    const r1 = makeWhatsAppRow({ id: "1", partyName: "Abdul Jabbar", phone: "+923201900011", balance: 50000, dueDate: "2026-10-20" });
    const r2 = makeWhatsAppRow({ id: "2", partyName: "Ali Abdullah", phone: "+923214614610", balance: 25000, dueDate: "2026-10-10", selectable: false });
    const r3 = makeWhatsAppRow({ id: "3", partyName: "Lahore Agro Mills", phone: "+923001112222", balance: 100000, dueDate: "2026-10-05" });
    const base: BillingListResult = {
      summary: { outstanding: 175000, readyCount: 2, overdueCount: 3, blockedCount: 1 },
      rows: [r1],
      allRows: [r1, r2, r3],
      total: 3,
      page: 1,
      pageSize: 25,
      parties: ["Abdul Jabbar", "Ali Abdullah", "Lahore Agro Mills"],
      employees: [],
      templates: [],
      schemaReady: true,
      truncated: false,
      searchCapped: false,
    };

    const result = applyClientWhatsAppBillingView(base, { ...defaultBillingFilters(), sort: "balance", dir: "desc" }, "abdu");
    expect(result.total).toBe(2);
    expect(result.rows.map((r) => r.id)).toEqual(["1", "2"]);
    expect(result.summary).toEqual({ outstanding: 75000, readyCount: 1, overdueCount: 2, blockedCount: 1 });
  });

  it("filters, sorts, summarizes, and paginates Email rows in memory", () => {
    const r1 = makeEmailRow({ id: "1", partyName: "Alpha Traders", email: "alpha@traders.pk", balance: 12000 });
    const r2 = makeEmailRow({ id: "2", partyName: "Beta Textiles", email: "beta@textiles.pk", balance: 8000, emailOk: false, selectable: false });
    const base: EmailBillingListResult = {
      summary: { outstanding: 20000, readyCount: 1, overdueCount: 2, blockedCount: 1 },
      rows: [r1, r2],
      allRows: [r1, r2],
      total: 2,
      page: 1,
      pageSize: 25,
      parties: ["Alpha Traders", "Beta Textiles"],
      employees: [],
      schemaReady: true,
      truncated: false,
    };

    const result = applyClientEmailBillingView(base, defaultBillingFilters(), "textiles.pk");
    expect(result.total).toBe(1);
    expect(result.rows.map((r) => r.id)).toEqual(["2"]);
    expect(result.summary.outstanding).toBe(8000);
    expect(result.summary.blockedCount).toBe(1);
  });
});
