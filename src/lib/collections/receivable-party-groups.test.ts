import { describe, expect, it } from "vitest";
import type { ReceivableListRow } from "@/actions/collections";
import { STANDARD_INVOICE_TEMPLATE_ID } from "@/lib/invoice-templates/registry";
import { BACKUP_BILL_TEMPLATE_ID, RENTAL_BILL_TEMPLATE_ID, UTILITY_BILL_TEMPLATE_ID } from "@/lib/invoice-templates/utility-bill/config";
import { groupBillsByType, groupReceivablesByParty, receivableBillColumns } from "./receivable-party-groups";

const RENT = RENTAL_BILL_TEMPLATE_ID;

function row(overrides: Partial<ReceivableListRow>): ReceivableListRow {
  return {
    id: "r1",
    partyId: "client-1",
    partyName: "Abdullah",
    taxId: "42101-0611186-7",
    contactPhone: "",
    referenceNo: "REC-1",
    description: "",
    outstanding: 100,
    amountTotal: 100,
    amountPaid: 0,
    dueDate: null,
    overdue: false,
    status: "invoiced",
    cadence: "once",
    sourceInvoiceTemplateId: null,
    lastDispatch: null,
    invoiceCount: 0,
    invoices: [],
    ...overrides,
  } as unknown as ReceivableListRow;
}

describe("receivableBillColumns", () => {
  it("adds one column per invoice type the company selected, in a fixed order", () => {
    expect(receivableBillColumns({ standardGranted: true, billGranted: true, rentalGranted: true }).map((c) => c.id))
      .toEqual([STANDARD_INVOICE_TEMPLATE_ID, RENTAL_BILL_TEMPLATE_ID, UTILITY_BILL_TEMPLATE_ID]);
    expect(receivableBillColumns({ billGranted: true })).toEqual([{ id: UTILITY_BILL_TEMPLATE_ID, label: "Electricity bill" }]);
    expect(receivableBillColumns({})).toEqual([]);
  });

  it("shows the backup generation bill first among the bills, then rental, then electricity", () => {
    expect(receivableBillColumns({ standardGranted: true, billGranted: true, rentalGranted: true, backupGranted: true }).map((c) => c.id))
      .toEqual([STANDARD_INVOICE_TEMPLATE_ID, BACKUP_BILL_TEMPLATE_ID, RENTAL_BILL_TEMPLATE_ID, UTILITY_BILL_TEMPLATE_ID]);
    expect(receivableBillColumns({ billGranted: true, backupGranted: true }).map((c) => c.id))
      .toEqual([BACKUP_BILL_TEMPLATE_ID, UTILITY_BILL_TEMPLATE_ID]);
    expect(receivableBillColumns({ backupGranted: true })).toEqual([{ id: BACKUP_BILL_TEMPLATE_ID, label: "Backup generation bill" }]);
  });
});

describe("groupBillsByType", () => {
  it("groups a client's bills by invoice type in column order, with manual bills under sales invoices", () => {
    const sections = groupBillsByType([
      row({ id: "p1", sourceInvoiceTemplateId: UTILITY_BILL_TEMPLATE_ID }),
      row({ id: "m1", sourceInvoiceTemplateId: RENTAL_BILL_TEMPLATE_ID }),
      row({ id: "s1", sourceInvoiceTemplateId: null }),
      row({ id: "p2", sourceInvoiceTemplateId: UTILITY_BILL_TEMPLATE_ID }),
    ]);
    expect(sections.map((s) => [s.label, s.bills.map((b) => b.id)])).toEqual([
      ["Sales invoice", ["s1"]],
      ["Monthly rental", ["m1"]],
      ["Electricity bill", ["p1", "p2"]],
    ]);
  });

  it("groups backup generation bills between sales invoices and monthly rental", () => {
    const sections = groupBillsByType([
      row({ id: "p1", sourceInvoiceTemplateId: UTILITY_BILL_TEMPLATE_ID }),
      row({ id: "b1", sourceInvoiceTemplateId: BACKUP_BILL_TEMPLATE_ID }),
      row({ id: "m1", sourceInvoiceTemplateId: RENTAL_BILL_TEMPLATE_ID }),
    ]);
    expect(sections.map((s) => [s.label, s.bills.map((b) => b.id)])).toEqual([
      ["Backup generation bill", ["b1"]],
      ["Monthly rental", ["m1"]],
      ["Electricity bill", ["p1"]],
    ]);
  });
});

describe("groupReceivablesByParty", () => {
  it("keeps one line per receivable when bill mode is off", () => {
    const groups = groupReceivablesByParty([row({ id: "a" }), row({ id: "b" })], false);
    expect(groups).toHaveLength(2);
    expect(groups[0].row).toBe(groups[0].primary);
  });

  it("groups by client id and sums each invoice type's outstanding amount", () => {
    const groups = groupReceivablesByParty([
      row({ id: "rent", sourceInvoiceTemplateId: RENT, outstanding: 125000, amountTotal: 125000 }),
      row({ id: "power1", sourceInvoiceTemplateId: UTILITY_BILL_TEMPLATE_ID, outstanding: 10000, amountTotal: 10000, dueDate: "2026-11-20" }),
      row({ id: "power2", sourceInvoiceTemplateId: UTILITY_BILL_TEMPLATE_ID, outstanding: 10000, amountTotal: 10000, dueDate: "2026-11-10" }),
      row({ id: "power3", sourceInvoiceTemplateId: UTILITY_BILL_TEMPLATE_ID, outstanding: 10000, amountTotal: 10000, dueDate: "2026-11-05" }),
    ], true);
    expect(groups).toHaveLength(1);
    const [group] = groups;
    expect(group.rows.map((r) => r.id)).toEqual(["rent", "power1", "power2", "power3"]);
    expect(group.billTotals).toEqual({ [RENT]: 125000, [UTILITY_BILL_TEMPLATE_ID]: 30000 });
    expect(group.row.outstanding).toBe(155000);
    expect(group.row.dueDate).toBe("2026-11-05");
    expect(group.primary.id).toBe("rent");
  });

  it("counts receivables without a source document as sales invoices", () => {
    const [group] = groupReceivablesByParty([
      row({ id: "manual", sourceInvoiceTemplateId: null, outstanding: 500 }),
      row({ id: "sale", sourceInvoiceTemplateId: STANDARD_INVOICE_TEMPLATE_ID, outstanding: 250 }),
    ], true);
    expect(group.billTotals).toEqual({ [STANDARD_INVOICE_TEMPLATE_ID]: 750 });
  });

  it("does not merge different clients, and never merges receivables without a client id", () => {
    const groups = groupReceivablesByParty([
      row({ id: "a", partyId: "client-1" }),
      row({ id: "b", partyId: "client-2" }),
      row({ id: "c", partyId: null, partyName: "Ali", taxId: "" }),
      row({ id: "d", partyId: null, partyName: "Ali", taxId: "" }),
    ], true);
    expect(groups.map((g) => g.rows.map((r) => r.id))).toEqual([["a"], ["b"], ["c"], ["d"]]);
  });

  it("marks a combined line overdue when any of its bills is overdue", () => {
    const [group] = groupReceivablesByParty([
      row({ id: "a", overdue: false }),
      row({ id: "b", overdue: true }),
    ], true);
    expect(group.row.overdue).toBe(true);
  });
});
