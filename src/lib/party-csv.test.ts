import { describe, expect, it } from "vitest";
import { serializeCsv } from "@/lib/csv/tabular-file";
import { FBR_DI_SANDBOX_BUYER_NAME } from "@/lib/fbr-sandbox-buyers";
import {
  PARTY_CSV_HEADERS,
  PARTY_RENTAL_CSV_HEADERS,
  buildPartyCsvWrite,
  buildPartyCsvWriteData,
  headersMatchPartyCsv,
  matchPartyRow,
  parsePartyCsvMatrix,
  parsePartyCsvText,
  partyCsvDbWriteFields,
  serializePartyCsv,
  type PartyCsvExisting,
} from "@/lib/party-csv";
import { buildImportTemplateCsv, importTemplateHeaders } from "@/lib/csv/import-templates";

const access = { canCreate: true, canUpdate: true };
const createOnly = { canCreate: true, canUpdate: false };

function customer(partial: Partial<PartyCsvExisting> & Pick<PartyCsvExisting, "id" | "name">): PartyCsvExisting {
  return {
    kind: "customer",
    ntn: "",
    cnic: "",
    strn: "",
    phone: "",
    address: "",
    registrationType: "Registered",
    province: "",
    ...partial,
  };
}

function row(cells: string[]) {
  return cells;
}

describe("party CSV parse and match", () => {
  it("rejects a lowercase header row as fatal", () => {
    const result = parsePartyCsvMatrix(
      PARTY_CSV_HEADERS.map((h) => h.toLowerCase()),
      [],
      "customer",
      [],
      access,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).toContain("header");
    }
  });

  it("matches NTN 12345678 to stored 1234567-8", () => {
    const existing = [customer({ id: "c1", name: "Acme", ntn: "1234567-8" })];
    const cells = row(["Acme", "12345678", "", "", "", "", "", ""]);
    const built = buildPartyCsvWrite(cells, "customer", existing, access);
    expect(built.ok).toBe(true);
    if (built.ok) {
      expect(built.write.action).toBe("update");
      expect(built.write.id).toBe("c1");
    }
  });

  it("skips sandbox fixture customer by NTN and leaves match unchanged", () => {
    const existing = [
      customer({
        id: "sb",
        name: FBR_DI_SANDBOX_BUYER_NAME,
        ntn: "2046004",
        strn: "3277876123456",
        address: "Karachi",
        province: "Sindh",
      }),
    ];
    const cells = row(["Other Name", "2046004", "", "3277876123456", "", "Sindh", "", "Karachi"]);
    const built = buildPartyCsvWrite(cells, "customer", existing, access);
    expect(built.ok).toBe(false);
    if (!built.ok) {
      expect(built.reason).toBe("sandbox_fixture");
    }
    expect(existing[0]!.name).toBe(FBR_DI_SANDBOX_BUYER_NAME);
  });

  it("skips duplicate_name when two blank-tax customers share a name", () => {
    const existing = [
      customer({ id: "a", name: "Walk-in Buyer" }),
      customer({ id: "b", name: "Walk-in Buyer" }),
    ];
    const data = buildPartyCsvWriteData(row(["Walk-in Buyer", "", "", "", "", "", "", ""]), "customer");
    expect(data.ok).toBe(true);
    if (!data.ok) return;
    const match = matchPartyRow("customer", data.data, existing);
    expect(match).toEqual({ type: "skip", reason: "duplicate_name" });
  });

  it("infers Unregistered for CNIC-only rows and matches on CNIC", () => {
    const existing = [customer({ id: "u1", name: "Ali", cnic: "4210112345671", registrationType: "Unregistered" })];
    const cells = row(["Ali", "", "42101-1234567-1", "", "", "", "03001234567", "Lahore"]);
    const built = buildPartyCsvWrite(cells, "customer", existing, access);
    expect(built.ok).toBe(true);
    if (built.ok) {
      expect(built.write.data.registrationType).toBe("Unregistered");
      expect(built.write.action).toBe("update");
    }
  });

  it("skips invalid NTN without a ready write", () => {
    const cells = row(["Bad NTN Co", "123", "", "", "", "", "", ""]);
    const built = buildPartyCsvWrite(cells, "customer", [], access);
    expect(built.ok).toBe(false);
    if (!built.ok) {
      expect(built.reason.toLowerCase()).toContain("ntn");
    }
  });

  it("strips formula guard so stored name has no leading apostrophe", () => {
    const csv = serializeCsv([...PARTY_CSV_HEADERS], [["=SUM(A1)", "", "", "", "", "", "", ""]]);
    const parsed = parsePartyCsvText(csv, "vendor", [], access);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.writes[0]?.data.name).toBe("=SUM(A1)");
  });

  it("update payload omits email", () => {
    const data = buildPartyCsvWriteData(row(["Acme", "1234567-8", "", "", "", "", "", ""]), "customer");
    expect(data.ok).toBe(true);
    if (!data.ok) return;
    const fields = partyCsvDbWriteFields(data.data);
    expect(fields).not.toHaveProperty("email");
    expect(Object.keys(fields).sort()).toEqual(
      ["address", "cnic", "name", "ntn", "phone", "province", "registrationType", "strn"].sort(),
    );
  });

  it("skips updates when the user only has create permission", () => {
    const existing = [customer({ id: "c1", name: "Acme", ntn: "1234567-8" })];
    const cells = row(["Acme", "1234567-8", "", "", "", "", "", ""]);
    const built = buildPartyCsvWrite(cells, "customer", existing, createOnly);
    expect(built.ok).toBe(false);
    if (!built.ok) expect(built.reason).toBe("permission_denied");
  });

  it("detects the same NTN and name twice in one file as fatal", () => {
    const matrix = [
      row(["Acme", "1234567-8", "", "", "", "", "", ""]),
      row(["Acme", "12345678", "", "", "", "", "", ""]),
    ];
    const result = parsePartyCsvMatrix([...PARTY_CSV_HEADERS], matrix, "customer", [], access);
    expect(result).toEqual({ ok: false, message: "Duplicate NTN and name in this file." });
  });

  it("allows different clients to share one NTN", () => {
    const matrix = [
      row(["Airflow Corporation", "1234567-8", "", "", "", "", "", ""]),
      row(["Jadeedx Pvt", "1234567-8", "", "", "", "", "", ""]),
    ];
    const result = parsePartyCsvMatrix([...PARTY_CSV_HEADERS], matrix, "customer", [], access);
    expect(result.ok).toBe(true);
  });

  it("creates a new client when the NTN matches an existing client with a different name", () => {
    const existing = [customer({ id: "c1", name: "Acme", ntn: "1234567-8" })];
    const data = buildPartyCsvWriteData(row(["Mughal Steels", "1234567-8", "", "", "", "", "", ""]), "customer");
    expect(data.ok).toBe(true);
    if (!data.ok) return;
    expect(matchPartyRow("customer", data.data, existing)).toEqual({ type: "create" });
  });

  it("expects exact header order", () => {
    expect(headersMatchPartyCsv([...PARTY_CSV_HEADERS])).toBe(true);
  });

  it("detects cross-column CNIC duplicate (NTN col vs CNIC col) for same name as fatal", () => {
    const matrix = [
      row(["Ali Traders", "3520212345671", "", "", "", "", "", ""]),
      row(["Ali Traders", "", "35202-1234567-1", "", "", "", "", ""]),
    ];
    const result = parsePartyCsvMatrix([...PARTY_CSV_HEADERS], matrix, "customer", [], access);
    expect(result).toEqual({ ok: false, message: "Duplicate CNIC and name in this file." });
  });

  it("detects duplicate blank-tax rows with the same name as fatal", () => {
    const matrix = [
      row(["Walk-in Buyer", "", "", "", "Registered", "Punjab", "", "Lahore"]),
      row(["walk-in buyer", "", "", "", "Registered", "Punjab", "", "Karachi"]),
    ];
    const result = parsePartyCsvMatrix([...PARTY_CSV_HEADERS], matrix, "customer", [], access);
    expect(result).toEqual({ ok: false, message: "Duplicate name in this file." });
  });

  it("ignores trailing completely-blank rows without creating phantom skips", () => {
    const matrix = [
      row(["Acme", "1234567-8", "", "", "Registered", "Punjab", "", "Lahore"]),
      row([""]),
      row(["", "", "", "", "", "", "", ""]),
    ];
    const result = parsePartyCsvMatrix([...PARTY_CSV_HEADERS], matrix, "customer", [], access);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.createCount).toBe(1);
      expect(result.skipCount).toBe(0);
    }
  });

  it("normalizes province aliases and rejects unrecognized provinces", () => {
    const alias = buildPartyCsvWriteData(
      row(["Islamabad Co", "1234567", "", "", "Registered", "ict", "", "Blue Area"]),
      "customer",
    );
    expect(alias.ok).toBe(true);
    if (alias.ok) expect(alias.data.province).toBe("Islamabad Capital Territory");

    const invalid = buildPartyCsvWriteData(
      row(["Bad Prov Co", "1234567", "", "", "Registered", "Atlantis", "", "Nowhere"]),
      "customer",
    );
    expect(invalid).toEqual({ ok: false, name: "Bad Prov Co", reason: "invalid_province" });
  });

  it("matches alphanumeric NTN case-insensitively", () => {
    const existing = [customer({ id: "v1", kind: "vendor", name: "Alpha Co", ntn: "K554433-2" })];
    const built = buildPartyCsvWrite(
      row(["Alpha Co", "k554433-2", "", "", "Registered", "kpk", "", "Peshawar"]),
      "vendor",
      existing,
      access,
    );
    expect(built.ok).toBe(true);
    if (built.ok) {
      expect(built.write.action).toBe("update");
      expect(built.write.id).toBe("v1");
      expect(built.write.data.province).toBe("Khyber Pakhtunkhwa");
    }
  });

  it("accepts 10-column rental CSV headers only when allowRental is enabled and preserves 8-column compatibility", () => {
    expect(headersMatchPartyCsv([...PARTY_RENTAL_CSV_HEADERS])).toBe(false);
    expect(headersMatchPartyCsv([...PARTY_RENTAL_CSV_HEADERS], { allowRental: true })).toBe(true);
    expect(headersMatchPartyCsv([...PARTY_CSV_HEADERS], { allowRental: true })).toBe(true);

    const matrix = [
      row(["Tenant A", "", "35202-1234567-1", "", "Unregistered", "Punjab", "+923001234567", "Shop 3", "C63", "125,000"]),
      row(["Tenant B", "", "", "", "Unregistered", "Punjab", "", "Shop 4", "B12", ""]),
      row(["Bad Rent", "", "", "", "Unregistered", "Punjab", "", "Shop 5", "B13", "-500"]),
    ];
    const parsed = parsePartyCsvMatrix([...PARTY_RENTAL_CSV_HEADERS], matrix, "customer", [], access, {
      allowRental: true,
    });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.createCount).toBe(2);
    expect(parsed.skipCount).toBe(1);
    expect(parsed.writes[0]?.data.houseNo).toBe("C63");
    expect(parsed.writes[0]?.data.monthlyRent).toBe(125000);
    expect(parsed.writes[1]?.data.houseNo).toBe("B12");
    expect(parsed.writes[1]?.data.monthlyRent).toBeNull();
    expect(partyCsvDbWriteFields(parsed.writes[0]!.data)).toMatchObject({
      houseNo: "C63",
      monthlyRent: 125000,
    });

    // Legacy 8-column upload on a rental-enabled tenant leaves houseNo and monthlyRent undefined on DB update.
    const legacy = parsePartyCsvMatrix(
      [...PARTY_CSV_HEADERS],
      [row(["Tenant A", "", "35202-1234567-1", "", "Unregistered", "Punjab", "+923001234567", "Shop 3"])],
      "customer",
      [],
      access,
      { allowRental: true },
    );
    expect(legacy.ok).toBe(true);
    if (!legacy.ok) return;
    const legacyFields = partyCsvDbWriteFields(legacy.writes[0]!.data);
    expect("houseNo" in legacyFields).toBe(false);
    expect("monthlyRent" in legacyFields).toBe(false);
  });

  it("includes Property no. and Monthly rent in CSV export and import template only when includeRental is enabled", () => {
    const sample = [
      customer({ id: "c1", name: "Abdullah", houseNo: "C63", monthlyRent: 125000 }),
    ];
    const standardCsv = serializePartyCsv(sample);
    expect(standardCsv).not.toContain("Property no.");
    expect(standardCsv).not.toContain("Monthly rent");

    const rentalCsv = serializePartyCsv(sample, { includeRental: true });
    expect(rentalCsv).toContain('"Property no.","Monthly rent"');
    expect(rentalCsv).toContain('"C63","125000"');

    expect(importTemplateHeaders({ mode: "party", kind: "customer", includeRental: false })).toEqual([
      ...PARTY_CSV_HEADERS,
    ]);
    expect(importTemplateHeaders({ mode: "party", kind: "customer", includeRental: true })).toEqual([
      ...PARTY_RENTAL_CSV_HEADERS,
    ]);
    expect(importTemplateHeaders({ mode: "party", kind: "vendor", includeRental: true })).toEqual([
      ...PARTY_CSV_HEADERS,
    ]);

    const tplCsv = buildImportTemplateCsv({ mode: "party", kind: "customer", includeRental: true });
    expect(tplCsv).toContain('"Property no.","Monthly rent"');
    expect(tplCsv).toContain('"C63","125000"');
  });
});
