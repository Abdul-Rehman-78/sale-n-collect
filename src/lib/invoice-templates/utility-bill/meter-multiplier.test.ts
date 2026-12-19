import { describe, expect, it } from "vitest";
import { BACKUP_BILL_TEMPLATE_ID, billDefaultConfigFor } from "@/lib/invoice-templates/utility-bill/config";
import { BACKUP_BILL_MANIFEST } from "@/lib/invoice-templates/utility-bill/manifest";
import { resolveUtilityBill, type UtilityBillPartyData } from "@/lib/invoice-templates/utility-bill/resolve";

const PARTY: UtilityBillPartyData = {
  name: "Tenant",
  cnic: "",
  ntn: "",
  address: "Street 1",
  houseNo: "",
  tariffCategory: "",
  meter: { number: "604991", type: "", previousReading: 1000 },
};

function resolveWith(values: Record<string, unknown>) {
  return resolveUtilityBill({
    templateId: BACKUP_BILL_TEMPLATE_ID,
    values: { "meter.currentReading": 1050, "lines.valueExSt": 5000, ...values },
    openedKeys: new Set(),
    creationDate: "2026-12-01",
    party: PARTY,
    config: billDefaultConfigFor(BACKUP_BILL_TEMPLATE_ID),
  });
}

describe("backup bill multiplying factor", () => {
  it("is an optional meter input that defaults to 1", () => {
    const input = BACKUP_BILL_MANIFEST.inputs.find((i) => i.key === "meter.multiplier");
    expect(input?.required).toBe(false);
    expect(input?.default).toBe(1);
  });

  it("uses consumed units as the quantity when the factor is not set", () => {
    const r = resolveWith({});
    expect(r.line.qty).toBe(50);
    expect(r.calc.consumedUnits).toBe(50);
  });

  it("multiplies the quantity by the factor but keeps consumed units unchanged", () => {
    const r = resolveWith({ "meter.multiplier": 2 });
    expect(r.line.qty).toBe(100);
    expect(r.readings.consumedUnits).toBe(50);
  });

  it("ignores a zero or blank factor and falls back to 1", () => {
    expect(resolveWith({ "meter.multiplier": 0 }).line.qty).toBe(50);
    expect(resolveWith({ "meter.multiplier": "" }).line.qty).toBe(50);
  });

  it("a typed quantity still wins over the factor", () => {
    expect(resolveWith({ "meter.multiplier": 2, "lines.qty": 7 }).line.qty).toBe(7);
  });
});
