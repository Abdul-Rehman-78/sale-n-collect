import { describe, expect, it } from "vitest";
import { countSheetIssues, emptySaleSheetJob, reduceSaleSheetEvent, sheetStreamInterrupted } from "./job-state";

describe("sale sheet import job", () => {
  it("keeps invoice progress after each streamed event", () => {
    let state = emptySaleSheetJob();
    state = reduceSaleSheetEvent(state, {
      type: "extracted",
      invoiceCount: 2,
      rows: [
        { rowNumber: 2, customerName: "Indus", ntn: "4410876", date: "2026-10-09", itemName: "Brake pad", qty: "150", rate: "3200", invoiceIndex: 0, message: "" },
        { rowNumber: 3, customerName: "Indus", ntn: "4410876", date: "2026-10-09", itemName: "Coolant", qty: "120", rate: "1850", invoiceIndex: 0, message: "" },
      ],
    });
    state = reduceSaleSheetEvent(state, { type: "making", index: 1, total: 2 });
    state = reduceSaleSheetEvent(state, { type: "saved", invoiceIndex: 0, number: "SI-0008", href: "/docs/sale_invoice/SI-0008" });
    state = reduceSaleSheetEvent(state, { type: "complete" });
    expect(state.phase).toBe("complete");
    expect(state.created).toBe(1);
    expect(state.rows.every((row) => row.invoiceHref === "/docs/sale_invoice/SI-0008")).toBe(true);
    expect(countSheetIssues(state.rows)).toBe(0);
  });

  it("marks every source row when a grouped invoice fails", () => {
    let state = reduceSaleSheetEvent(emptySaleSheetJob(), {
      type: "extracted",
      invoiceCount: 1,
      rows: [
        { rowNumber: 2, customerName: "QA", ntn: "7654321", date: "2026-10-23", itemName: "Item A", qty: "1", rate: "100", invoiceIndex: 0, message: "" },
        { rowNumber: 3, customerName: "", ntn: "7654321", date: "", itemName: "Item B", qty: "2", rate: "200", invoiceIndex: 0, message: "" },
      ],
    });
    state = reduceSaleSheetEvent(state, { type: "failed", invoiceIndex: 0, message: "Could not create this sale invoice." });
    expect(state.rows[0]?.message).toBe("Could not create this sale invoice.");
    expect(state.rows[1]?.message).toBe("Could not create this sale invoice.");
    expect(state.rows[0]?.invoiceNumber).toBeUndefined();
    expect(state.rows[1]?.invoiceNumber).toBeUndefined();
  });

  it("marks only the invoice that failed", () => {
    let state = reduceSaleSheetEvent(emptySaleSheetJob(), {
      type: "extracted",
      invoiceCount: 1,
      rows: [
        { rowNumber: 5, customerName: "Indus", ntn: "4410876", date: "2026-10-09", itemName: "Brake pad", qty: "150", rate: "3200", invoiceIndex: 0, message: "" },
        { rowNumber: 6, customerName: "", ntn: "4410876", date: "", itemName: "Coolant", qty: "120", rate: "1850", invoiceIndex: null, message: "Customer name is required on the first row for this NTN." },
      ],
    });
    state = reduceSaleSheetEvent(state, { type: "failed", invoiceIndex: 0, message: "Could not create this sale invoice." });
    expect(state.rows[0]?.message).toBe("Could not create this sale invoice.");
    expect(state.rows[1]?.message).toContain("Customer name");
    expect(countSheetIssues(state.rows)).toBe(2);
  });

  it("treats a stream that stops before complete as unfinished", () => {
    let state = reduceSaleSheetEvent(emptySaleSheetJob(), { type: "making", index: 1, total: 2 });
    expect(sheetStreamInterrupted(state)).toBe(true);
    state = reduceSaleSheetEvent(state, { type: "complete" });
    expect(sheetStreamInterrupted(state)).toBe(false);
    expect(sheetStreamInterrupted(reduceSaleSheetEvent(emptySaleSheetJob(), { type: "error", message: "Import failed." }))).toBe(false);
  });
});
