import { beforeEach, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  document: { findUnique: vi.fn() }, party: { findFirst: vi.fn() },
  receivable: { findFirst: vi.fn(), create: vi.fn(), update: vi.fn() },
  receivableStatusHistory: { create: vi.fn() },
  collectionInvoice: { findFirst: vi.fn(), create: vi.fn() },
  collectionInvoiceLine: { createMany: vi.fn() },
}));
vi.mock("@/lib/db", () => ({ db: m }));
vi.mock("@/lib/app-settings", () => ({ getAppSetting: vi.fn(async () => null) }));
vi.mock("@/lib/collections/numbering", () => ({ nextReceivableReference: vi.fn(async () => "RCV-1") }));
vi.mock("@/lib/collections/print-data", () => ({ resolveDefaultCollectionTemplate: vi.fn(async () => ({ titleKey: "default", type: "invoice" })) }));

import { linkPostedSalesDocument } from "@/lib/collections/sales-link";

beforeEach(() => {
  vi.resetAllMocks();
  m.document.findUnique.mockResolvedValue({ id: "doc", tenantId: "tenant", type: "sale_invoice", number: "SI-1", status: "posted", partyId: "party", date: "2026-11-15", grandTotal: 236, subtotal: 200, taxAmount: 36, lines: [{ description: "First", qty: 2, rate: 50, amount: 100 }, { description: "Second", qty: 1, rate: 100, amount: 100 }] });
  m.party.findFirst.mockResolvedValue({ name: "Customer" });
  m.receivable.findFirst.mockResolvedValue(null);
  m.receivable.create.mockResolvedValue({ id: "receivable", partyName: "Customer" });
  m.collectionInvoice.findFirst.mockResolvedValue(null);
  m.collectionInvoice.create.mockResolvedValue({ id: "invoice" });
});

it("creates all collection invoice lines in one batch before marking the receivable invoiced", async () => {
  expect(await linkPostedSalesDocument("doc")).toBe(true);
  expect(m.collectionInvoiceLine.createMany).toHaveBeenCalledWith({ data: [
    { invoiceId: "invoice", receivableId: "receivable", description: "First", qty: 2, rate: 50, amount: 100 },
    { invoiceId: "invoice", receivableId: "receivable", description: "Second", qty: 1, rate: 100, amount: 100 },
  ] });
  expect(m.receivable.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: "invoiced" }) }));
  expect(m.collectionInvoiceLine.createMany.mock.invocationCallOrder[0]).toBeLessThan(m.receivable.update.mock.invocationCallOrder[0]);
});

it("keeps the receivable pending if inserting the collection invoice lines fails", async () => {
  m.collectionInvoiceLine.createMany.mockRejectedValue(new Error("insert failed"));
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    expect(await linkPostedSalesDocument("doc")).toBe(true);
    expect(m.receivable.update).not.toHaveBeenCalled();
  } finally {
    error.mockRestore();
  }
});
