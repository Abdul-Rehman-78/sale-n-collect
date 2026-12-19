import { describe, expect, it } from "vitest";
import { attentionFields, needsAttention } from "./attention";
import { boardColumnBlockReason, boardColumnFor, DEFAULT_BOARD_LAYOUT } from "./board";
import type { BoardLayout } from "./board-layout";
import { DEFAULT_SALES_FEED, parseSalesFeed, sanitizeSalesFeed, salesFeedIncludes } from "./sales-feed";
import type { ReceivableListRow } from "@/actions/collections";

const caps = { role: "admin", canGenerate: true, canConfirmPayment: true, canWriteoff: true };
const linked = (values: Record<string, unknown> = {}) => ({
  id: "r1", status: "pending", cadence: "once", boardStage: null, outstanding: 100, amountPaid: 0,
  sourceDocumentId: "doc-1", contactEmail: "client@example.com", contactPhone: "+923001234567", dueDate: "2026-12-01",
  createdAt: "2026-11-01T00:00:00Z", updatedAt: "2026-11-01T00:00:00Z", partyName: "A", referenceNo: "R-1", invoices: [], ...values,
}) as unknown as ReceivableListRow;

describe("attention needed", () => {
  it("ignores receivables that were not linked from a sales document", () => {
    expect(attentionFields(linked({ sourceDocumentId: null, contactEmail: "" }))).toEqual([]);
  });

  it("lists each missing detail for a linked, open receivable", () => {
    expect(attentionFields(linked())).toEqual([]);
    expect(attentionFields(linked({ contactEmail: "" }))).toEqual(["email"]);
    expect(attentionFields(linked({ contactEmail: "not-an-email" }))).toEqual(["email"]);
    expect(attentionFields(linked({ contactPhone: "" }))).toEqual(["phone"]);
    expect(attentionFields(linked({ contactPhone: "12" }))).toEqual(["phone"]);
    expect(attentionFields(linked({ dueDate: null }))).toEqual([]);
    expect(needsAttention(linked({ contactEmail: "", dueDate: null }))).toBe(true);
    expect(needsAttention(linked({ dueDate: null }))).toBe(false);
  });

  it("never asks for details on a sent or closed receivable", () => {
    expect(attentionFields(linked({ status: "sent", contactPhone: "" }))).toEqual([]);
    expect(boardColumnFor(linked({ status: "sent", contactPhone: "" }))).toBe("sent");
    expect(attentionFields(linked({ status: "paid", contactEmail: "" }))).toEqual([]);
    expect(attentionFields(linked({ status: "written_off", contactEmail: "" }))).toEqual([]);
  });

  it("places a linked receivable with missing details in the leftmost Attention needed lane", () => {
    const missing = linked({ contactEmail: "" });
    expect(boardColumnFor(missing)).toBe("attention");
    expect(boardColumnFor(linked())).toBe("pending");
    // Legacy monthly rows keep their old exemption from Attention needed even though the Monthly lane is retired.
    expect(boardColumnFor(linked({ contactEmail: "", cadence: "monthly" }))).not.toBe("attention");
  });

  it("keeps the lane out of the way when the company hides it", () => {
    const hidden: BoardLayout = { columns: DEFAULT_BOARD_LAYOUT.columns.map((c) => (c.key === "attention" ? { ...c, hidden: true } : c)) };
    expect(boardColumnFor(linked({ contactEmail: "" }), hidden)).toBe("pending");
  });

  it("does not let a card leave or enter the computed lane by drag", () => {
    expect(boardColumnBlockReason(linked({ contactEmail: "" }), "sent", caps)).toMatch(/Add the missing details/);
    expect(boardColumnBlockReason(linked(), "attention", caps)).toMatch(/fills in by itself/);
  });
});

describe("sales feed setting", () => {
  it("defaults to sale invoices only", () => {
    expect(parseSalesFeed(null)).toEqual(DEFAULT_SALES_FEED);
    expect(parseSalesFeed("not json")).toEqual(DEFAULT_SALES_FEED);
    expect(salesFeedIncludes(DEFAULT_SALES_FEED, "sale_invoice")).toBe(true);
    expect(salesFeedIncludes(DEFAULT_SALES_FEED, "sale_invoice_nontax")).toBe(false);
  });

  it("keeps only feedable invoice types, in order, without duplicates", () => {
    expect(sanitizeSalesFeed({ feedDocumentTypes: ["sale_invoice_nontax", "sale_quotation", "sale_invoice", "sale_invoice"] })).toEqual({
      feedDocumentTypes: ["sale_invoice", "sale_invoice_nontax"],
    });
    expect(sanitizeSalesFeed({ feedDocumentTypes: [] })).toEqual({ feedDocumentTypes: [] });
    expect(salesFeedIncludes({ feedDocumentTypes: [] }, "sale_invoice")).toBe(false);
    expect(salesFeedIncludes(DEFAULT_SALES_FEED, "sale_order")).toBe(false);
  });
});
