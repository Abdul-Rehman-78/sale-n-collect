import { describe, expect, it } from "vitest";
import { billKindOfTemplate, checkBillAllocations, type OpenBill } from "@/lib/bank-statement/bill-allocation";

const bill = (id: string, partyId: string, outstanding: number, kind: "electricity" | "rental" = "electricity"): OpenBill => ({
  receivableId: id,
  partyId,
  kind,
  referenceNo: `RCV-${id}`,
  invoiceNo: `INV-${id}`,
  invoiceDate: "2026-05-25",
  total: outstanding,
  paid: 0,
  outstanding,
});
const bills = new Map<string, OpenBill>([
  ["e1", bill("e1", "p1", 1000)],
  ["r1", bill("r1", "p1", 5000, "rental")],
  ["x1", bill("x1", "p2", 800)],
]);

describe("checkBillAllocations", () => {
  it("accepts a full payment to one bill", () => {
    expect(checkBillAllocations({ credit: 1000, partyId: "p1", allocations: [{ receivableId: "e1", amount: 1000 }], billsById: bills })).toEqual({ ok: true });
  });

  it("accepts a split across the electricity and rental bill that adds up to the credit", () => {
    const result = checkBillAllocations({
      credit: 3000,
      partyId: "p1",
      allocations: [{ receivableId: "e1", amount: 1000 }, { receivableId: "r1", amount: 2000 }],
      billsById: bills,
    });
    expect(result).toEqual({ ok: true });
  });

  it("clears the allocations when the list is empty", () => {
    expect(checkBillAllocations({ credit: 500, partyId: null, allocations: [], billsById: bills })).toEqual({ ok: true });
  });

  it("rejects a bill of another client", () => {
    const result = checkBillAllocations({ credit: 800, partyId: "p1", allocations: [{ receivableId: "x1", amount: 800 }], billsById: bills });
    expect(result.ok).toBe(false);
  });

  it("rejects more than the bill still owes", () => {
    const result = checkBillAllocations({ credit: 1500, partyId: "p1", allocations: [{ receivableId: "e1", amount: 1500 }], billsById: bills });
    expect(result.ok).toBe(false);
  });

  it("accepts a partial split: the rest of the credit stays unassigned", () => {
    const result = checkBillAllocations({ credit: 1500, partyId: "p1", allocations: [{ receivableId: "e1", amount: 1000 }], billsById: bills });
    expect(result).toEqual({ ok: true });
  });

  it("rejects allocations that add up to more than the credit", () => {
    const result = checkBillAllocations({
      credit: 1500,
      partyId: "p1",
      allocations: [{ receivableId: "e1", amount: 1000 }, { receivableId: "r1", amount: 600 }],
      billsById: bills,
    });
    expect(result.ok).toBe(false);
  });

  it("rejects a zero amount and a repeated bill", () => {
    expect(checkBillAllocations({ credit: 0, partyId: "p1", allocations: [{ receivableId: "e1", amount: 0 }], billsById: bills }).ok).toBe(false);
    expect(
      checkBillAllocations({
        credit: 2000,
        partyId: "p1",
        allocations: [{ receivableId: "e1", amount: 1000 }, { receivableId: "e1", amount: 1000 }],
        billsById: bills,
      }).ok,
    ).toBe(false);
  });

  it("rejects a bill that is no longer open", () => {
    const result = checkBillAllocations({ credit: 100, partyId: "p1", allocations: [{ receivableId: "gone", amount: 100 }], billsById: bills });
    expect(result.ok).toBe(false);
  });
});

describe("billKindOfTemplate", () => {
  it("maps the two bill templates and ignores others", () => {
    expect(billKindOfTemplate("inv_fbr_utility_bill", "inv_fbr_utility_bill", "inv_fbr_rental_bill")).toBe("electricity");
    expect(billKindOfTemplate("inv_fbr_rental_bill", "inv_fbr_utility_bill", "inv_fbr_rental_bill")).toBe("rental");
    expect(billKindOfTemplate("standard", "inv_fbr_utility_bill", "inv_fbr_rental_bill")).toBeNull();
  });
});
