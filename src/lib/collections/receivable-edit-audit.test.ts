import { describe, expect, it } from "vitest";
import { describeReceivableEdit, diffReceivableEdit, invoicesOutOfStep } from "@/lib/collections/receivable-edit-audit";

const before = {
  partyName: "Umber Syed",
  contactPhone: "+923001234567",
  contactEmail: "",
  taxId: "",
  description: "Filing of Income Tax Return FY-2026",
  invoiceDate: "2026-11-13",
  dueDate: "2026-11-13T00:00:00+00:00",
  amountTotal: "7500",
  previousBalance: "0",
};

describe("receivable edit audit", () => {
  it("records an amount change and names the sent invoice that still shows the old total", () => {
    const changes = diffReceivableEdit(before, { ...before, amountTotal: 5000, previousBalance: 0, dueDate: "2026-11-13" });
    expect(changes).toEqual([{ field: "amountTotal", label: "amount", from: 7500, to: 5000 }]);
    const stale = invoicesOutOfStep([{ invoiceNo: "COL-0046", total: 7500 }], 5000);
    expect(describeReceivableEdit(changes, stale)).toBe(
      "Edited: amount 7,500 → 5,000. Sent invoice COL-0046 (Rs 7,500) not updated.",
    );
  });

  it("ignores a save that changes nothing, including date and number formatting", () => {
    expect(diffReceivableEdit(before, { ...before, amountTotal: 7500, dueDate: "2026-11-13", partyName: " Umber Syed " })).toEqual([]);
    expect(describeReceivableEdit([])).toBe("");
  });

  it("lists text changes and leaves out an invoice that already matches", () => {
    const changes = diffReceivableEdit(before, { ...before, contactEmail: "a@b.pk", dueDate: "2026-12-01" });
    expect(describeReceivableEdit(changes, invoicesOutOfStep([{ invoiceNo: "COL-0046", total: 7500 }], 7500))).toBe(
      'Edited: due date "2026-11-13" → "2026-12-01"; email "blank" → "a@b.pk".',
    );
  });
});
