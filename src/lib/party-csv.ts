import { createHash } from "node:crypto";
import { parseCsv, serializeCsv, stripFormulaGuard } from "@/lib/csv/tabular-file";
import { isFbrSandboxBuyerName } from "@/lib/fbr-sandbox-buyers";
import { formatCnicInputAsYouType, formatStrnInputAsYouType, normalizeNtn } from "@/lib/format";
import {
  PARTY_CSV_HEADERS,
  PARTY_RENTAL_CSV_HEADERS,
  partyCsvHeaders,
  type PartyCsvKind,
} from "@/lib/party-csv-headers";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { PK_PROVINCES } from "@/lib/pk-provinces";
import { partySchema } from "@/lib/validations/party";

export {
  PARTY_CSV_HEADERS,
  PARTY_RENTAL_CSV_HEADERS,
  partyCsvHeaders,
  type PartyCsvKind,
} from "@/lib/party-csv-headers";

export type PartyCsvExisting = {
  id: string;
  kind: string;
  name: string;
  ntn: string;
  cnic: string;
  strn: string;
  phone: string;
  address: string;
  registrationType: string;
  province: string;
  email?: string;
  houseNo?: string;
  monthlyRent?: number | null;
};

export type PartyCsvWriteData = {
  kind: PartyCsvKind;
  name: string;
  ntn: string;
  cnic: string;
  strn: string;
  phone: string;
  address: string;
  registrationType: "Registered" | "Unregistered";
  province: string;
  houseNo?: string;
  monthlyRent?: number | null;
  email?: string;
  meterNo?: string;
};

export type PartyCsvWrite = {
  row: number;
  action: "create" | "update";
  id?: string;
  data: PartyCsvWriteData;
};

export type PartyCsvPreviewRow =
  | { row: number; status: "ready"; action: "create" | "update"; name: string }
  | { row: number; status: "skipped"; name: string; reason: string };

export type PartyCsvParseSuccess = {
  ok: true;
  writes: PartyCsvWrite[];
  previewRows: PartyCsvPreviewRow[];
  createCount: number;
  updateCount: number;
  skipCount: number;
};

export type PartyCsvParseResult = PartyCsvParseSuccess | { ok: false; message: string };

export type PartyCsvAccess = {
  canCreate: boolean;
  canUpdate: boolean;
};

function stripTaxIdCell(cell: string) {
  return cell.replace(/[\s,]/g, "");
}

function cnicDigits(value: string) {
  return value.replace(/\D/g, "");
}

function strnDigits(value: string) {
  return value.replace(/\D/g, "");
}

function headersEqual(headers: string[], expected: readonly string[]) {
  return headers.length === expected.length && expected.every((header, index) => headers[index] === header);
}

export function headersMatchPartyCsv(headers: string[], opts?: { allowRental?: boolean }) {
  if (headersEqual(headers, PARTY_CSV_HEADERS)) return true;
  if (opts?.allowRental && headersEqual(headers, PARTY_RENTAL_CSV_HEADERS)) return true;
  return false;
}

function cleanRow(raw: string[]): string[] {
  return raw.map((cell) => stripFormulaGuard(cell).trim());
}

function parseRegistrationToken(
  token: string,
  ntnNorm: string,
  strn: string,
  cnic: string,
): "Registered" | "Unregistered" | null {
  const trimmed = token.trim();
  if (!trimmed) {
    if (ntnNorm || strn) return "Registered";
    if (cnic) return "Unregistered";
    return "Registered";
  }
  const lower = trimmed.toLowerCase();
  if (lower === "registered") return "Registered";
  if (lower === "unregistered") return "Unregistered";
  return null;
}

const PROVINCE_ALIASES: Record<string, string> = {
  ...Object.fromEntries(PK_PROVINCES.map((p) => [p.toLowerCase(), p])),
  ict: "Islamabad Capital Territory",
  islamabad: "Islamabad Capital Territory",
  kpk: "Khyber Pakhtunkhwa",
  kp: "Khyber Pakhtunkhwa",
  ajk: "Azad Jammu and Kashmir",
  gb: "Gilgit-Baltistan",
  sind: "Sindh",
};

function normalizeProvinceToken(raw: string): { ok: true; value: string } | { ok: false } {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, value: "" };
  const normalized = PROVINCE_ALIASES[trimmed.toLowerCase().replace(/\s+/g, " ")];
  if (!normalized) return { ok: false };
  return { ok: true, value: normalized };
}

function ntnMatchKey(raw: string): string {
  const norm = normalizeNtn(raw || "");
  return /[A-Za-z]/.test(norm) ? norm.toUpperCase() : norm;
}

type MatchResult =
  | { type: "create" }
  | { type: "update"; id: string; existingName: string }
  | { type: "skip"; reason: "duplicate_ntn" | "duplicate_cnic" | "duplicate_name" };

type PartyMatchIndex = {
  byNtnName: Map<string, PartyCsvExisting[]>;
  byCnicName: Map<string, PartyCsvExisting[]>;
  byBlankName: Map<string, PartyCsvExisting[]>;
  sandboxRows: PartyCsvExisting[];
};

function pushBucket(map: Map<string, PartyCsvExisting[]>, key: string, row: PartyCsvExisting) {
  const bucket = map.get(key);
  if (bucket) bucket.push(row);
  else map.set(key, [row]);
}

function buildPartyMatchIndex(kind: PartyCsvKind, existing: PartyCsvExisting[]): PartyMatchIndex {
  const byNtnName = new Map<string, PartyCsvExisting[]>();
  const byCnicName = new Map<string, PartyCsvExisting[]>();
  const byBlankName = new Map<string, PartyCsvExisting[]>();
  const sandboxRows: PartyCsvExisting[] = [];

  for (const row of existing) {
    if (row.kind !== kind) continue;
    const nameKey = row.name.trim().toLowerCase();
    const ntnKey = ntnMatchKey(row.ntn || "");
    const cnicKey = cnicDigits(row.cnic || "");
    if (ntnKey) {
      pushBucket(byNtnName, `${ntnKey}|${nameKey}`, row);
    } else if (cnicKey) {
      pushBucket(byCnicName, `${cnicKey}|${nameKey}`, row);
    } else {
      pushBucket(byBlankName, nameKey, row);
    }
    if (kind === "customer" && isFbrSandboxBuyerName(row.name)) {
      sandboxRows.push(row);
    }
  }

  return { byNtnName, byCnicName, byBlankName, sandboxRows };
}

function matchPartyRowFromIndex(data: PartyCsvWriteData, index: PartyMatchIndex): MatchResult {
  const nameKey = data.name.trim().toLowerCase();
  const ntnKey = data.ntn ? ntnMatchKey(data.ntn) : "";

  if (ntnKey) {
    const candidates = index.byNtnName.get(`${ntnKey}|${nameKey}`) ?? [];
    if (candidates.length === 0) return { type: "create" };
    if (candidates.length === 1) {
      return { type: "update", id: candidates[0]!.id, existingName: candidates[0]!.name };
    }
    return { type: "skip", reason: "duplicate_ntn" };
  }

  const cnic = data.cnic;
  if (cnic) {
    const candidates = index.byCnicName.get(`${cnic}|${nameKey}`) ?? [];
    if (candidates.length === 0) return { type: "create" };
    if (candidates.length === 1) {
      return { type: "update", id: candidates[0]!.id, existingName: candidates[0]!.name };
    }
    return { type: "skip", reason: "duplicate_cnic" };
  }

  const candidates = index.byBlankName.get(nameKey) ?? [];
  if (candidates.length === 0) return { type: "create" };
  if (candidates.length === 1) {
    return { type: "update", id: candidates[0]!.id, existingName: candidates[0]!.name };
  }
  return { type: "skip", reason: "duplicate_name" };
}

export function matchPartyRow(
  kind: PartyCsvKind,
  data: PartyCsvWriteData,
  existing: PartyCsvExisting[],
): MatchResult {
  return matchPartyRowFromIndex(data, buildPartyMatchIndex(kind, existing));
}

function fatalDuplicateKeys(rows: string[][]): string | null {
  const ntnSeen = new Map<string, number>();
  const cnicSeen = new Map<string, number>();
  const blankSeen = new Map<string, number>();
  for (let index = 0; index < rows.length; index += 1) {
    const cells = cleanRow(rows[index]!);
    if (cells.every((cell) => cell === "")) continue;
    const nameKey = (cells[0] ?? "").trim().toLowerCase();
    let ntnRaw = stripTaxIdCell(cells[1] ?? "");
    let cnicRaw = stripTaxIdCell(cells[2] ?? "");
    const ntnDigits = ntnRaw.replace(/\D/g, "");
    if (ntnDigits.length === 13 && /^[\d-]+$/.test(ntnRaw) && !cnicRaw) {
      cnicRaw = ntnDigits;
      ntnRaw = "";
    }
    const ntnKey = ntnRaw ? ntnMatchKey(ntnRaw) : "";
    const cnicKey = cnicDigits(cnicRaw);
    if (ntnKey) {
      const key = `${ntnKey}|${nameKey}`;
      if (ntnSeen.has(key)) return "Duplicate NTN and name in this file.";
      ntnSeen.set(key, index);
      continue;
    }
    if (cnicKey) {
      const key = `${cnicKey}|${nameKey}`;
      if (cnicSeen.has(key)) return "Duplicate CNIC and name in this file.";
      cnicSeen.set(key, index);
      continue;
    }
    if (nameKey) {
      if (blankSeen.has(nameKey)) return "Duplicate name in this file.";
      blankSeen.set(nameKey, index);
    }
  }
  return null;
}

export function buildPartyCsvWriteData(
  cells: string[],
  kind: PartyCsvKind,
  opts?: { hasRentalColumns?: boolean; email?: string; meterNo?: string },
):
  | { ok: true; data: PartyCsvWriteData }
  | { ok: false; name: string; reason: string } {
  const name = (cells[0] ?? "").trim();
  if (!name) return { ok: false, name: "", reason: "missing_name" };

  let ntnInput = stripTaxIdCell(cells[1] ?? "");
  let cnicInput = stripTaxIdCell(cells[2] ?? "");
  const strnInput = stripTaxIdCell(cells[3] ?? "");
  // An individual's NTN is their 13-digit CNIC: move it to the CNIC column when that column is empty.
  const ntnDigits = ntnInput.replace(/\D/g, "");
  if (ntnDigits.length === 13 && /^[\d-]+$/.test(ntnInput) && !cnicInput) {
    cnicInput = ntnDigits;
    ntnInput = "";
  }
  const ntnNorm = ntnInput ? normalizeNtn(ntnInput) : "";
  const cnic = cnicInput ? cnicDigits(cnicInput) : "";
  const strn = strnInput ? strnDigits(strnInput) : "";

  const registration = parseRegistrationToken(cells[4] ?? "", ntnNorm, strn, cnic);
  if (!registration) {
    return { ok: false, name, reason: "invalid_registration" };
  }

  const provinceCheck = normalizeProvinceToken(cells[5] ?? "");
  if (!provinceCheck.ok) {
    return { ok: false, name, reason: "invalid_province" };
  }

  const hasRentalColumns = Boolean(opts?.hasRentalColumns);
  const parsed = partySchema.safeParse({
    kind,
    name,
    ntn: ntnInput,
    strn: strnInput,
    phone: (cells[6] ?? "").trim(),
    address: (cells[7] ?? "").trim(),
    registrationType: registration,
    cnic: cnicInput,
    province: provinceCheck.value,
    ...(hasRentalColumns
      ? {
          houseNo: (cells[8] ?? "").trim(),
          monthlyRent: (cells[9] ?? "").trim(),
        }
      : {}),
    email: (opts?.email ?? "").trim(),
    requireFbr: false,
  });

  if (!parsed.success) {
    return {
      ok: false,
      name,
      reason: parsed.error.issues[0]?.message ?? "invalid_row",
    };
  }

  const data: PartyCsvWriteData = {
    kind,
    name: parsed.data.name,
    ntn: parsed.data.ntn ? normalizeNtn(parsed.data.ntn) : "",
    cnic: parsed.data.cnic ? cnicDigits(parsed.data.cnic) : "",
    strn: parsed.data.strn ? strnDigits(parsed.data.strn) : "",
    phone: parsed.data.phone,
    address: parsed.data.address,
    registrationType: parsed.data.registrationType,
    province: parsed.data.province ?? "",
    ...(hasRentalColumns
      ? {
          houseNo: parsed.data.houseNo ?? "",
          monthlyRent: parsed.data.monthlyRent ?? null,
        }
      : {}),
    email: parsed.data.email ?? "",
    meterNo: (opts?.meterNo ?? "").trim(),
  };

  return { ok: true, data };
}

/** Fields passed to db.party.update — never includes email, regionId, tenantId, or id. */
export function partyCsvDbWriteFields(data: PartyCsvWriteData) {
  return {
    name: data.name,
    ntn: data.ntn,
    cnic: data.cnic ? formatCnicInputAsYouType(data.cnic) : "",
    strn: data.strn ? formatStrnInputAsYouType(data.strn) : "",
    phone: data.phone,
    address: data.address,
    registrationType: data.registrationType,
    province: data.province,
    // Blank rental cells leave the saved property number and rent unchanged.
    ...(data.email ? { email: data.email } : {}),
    ...(data.meterNo ? { meterNo: data.meterNo } : {}),
    ...(data.houseNo ? { houseNo: data.houseNo } : {}),
    ...(data.monthlyRent != null ? { monthlyRent: data.monthlyRent } : {}),
  };
}

function buildPartyCsvWriteWithIndex(
  cells: string[],
  kind: PartyCsvKind,
  index: PartyMatchIndex,
  access: PartyCsvAccess,
  opts?: { hasRentalColumns?: boolean; email?: string; meterNo?: string },
): { ok: true; write: PartyCsvWrite; name: string } | { ok: false; name: string; reason: string } {
  const built = buildPartyCsvWriteData(cells, kind, opts);
  if (!built.ok) return built;

  const { data } = built;
  const match = matchPartyRowFromIndex(data, index);

  if (kind === "customer") {
    const matchedSandbox =
      match.type === "update" && isFbrSandboxBuyerName(match.existingName);
    // A sandbox fixture keeps its tax numbers reserved, so a differently named client cannot reuse them.
    const sharesSandboxTaxId = index.sandboxRows.some(
      (row) =>
        (data.ntn && ntnMatchKey(row.ntn || "") === ntnMatchKey(data.ntn)) ||
        (data.cnic && cnicDigits(row.cnic || "") === data.cnic),
    );
    if (isFbrSandboxBuyerName(data.name) || matchedSandbox || sharesSandboxTaxId) {
      return { ok: false, name: data.name, reason: "sandbox_fixture" };
    }
  }

  if (match.type === "skip") {
    return { ok: false, name: data.name, reason: match.reason };
  }

  const action = match.type === "create" ? "create" : "update";
  if (action === "create" && !access.canCreate) {
    return { ok: false, name: data.name, reason: "permission_denied" };
  }
  if (action === "update" && !access.canUpdate) {
    return { ok: false, name: data.name, reason: "permission_denied" };
  }

  const write: PartyCsvWrite = {
    row: 0,
    action,
    data,
    ...(match.type === "update" ? { id: match.id } : {}),
  };
  return { ok: true, name: data.name, write };
}

export function buildPartyCsvWrite(
  cells: string[],
  kind: PartyCsvKind,
  existing: PartyCsvExisting[],
  access: PartyCsvAccess,
  opts?: { hasRentalColumns?: boolean; email?: string; meterNo?: string },
): { ok: true; write: PartyCsvWrite; name: string } | { ok: false; name: string; reason: string } {
  return buildPartyCsvWriteWithIndex(cells, kind, buildPartyMatchIndex(kind, existing), access, opts);
}

export function parsePartyCsvMatrix(
  headers: string[],
  matrixRows: string[][],
  kind: PartyCsvKind,
  existing: PartyCsvExisting[],
  access: PartyCsvAccess,
  opts?: { allowRental?: boolean },
): PartyCsvParseResult {
  if (!headersMatchPartyCsv(headers, opts)) {
    return {
      ok: false,
      message: "CSV header row does not match the required party template.",
    };
  }

  const hasRentalColumns = Boolean(opts?.allowRental && headersEqual(headers, PARTY_RENTAL_CSV_HEADERS));
  const expectedLength = hasRentalColumns ? PARTY_RENTAL_CSV_HEADERS.length : PARTY_CSV_HEADERS.length;

  const duplicateMessage = fatalDuplicateKeys(matrixRows);
  if (duplicateMessage) return { ok: false, message: duplicateMessage };

  const matchIndex = buildPartyMatchIndex(kind, existing);
  const writes: PartyCsvWrite[] = [];
  const previewRows: PartyCsvPreviewRow[] = [];
  let createCount = 0;
  let updateCount = 0;
  let skipCount = 0;

  for (let index = 0; index < matrixRows.length; index += 1) {
    const rowNumber = index + 1;
    const cells = cleanRow(matrixRows[index]!);
    if (cells.every((cell) => cell === "")) continue;
    while (cells.length < expectedLength) cells.push("");

    const built = buildPartyCsvWriteWithIndex(cells, kind, matchIndex, access, { hasRentalColumns });
    if (!built.ok) {
      skipCount += 1;
      previewRows.push({
        row: rowNumber,
        status: "skipped",
        name: built.name || "(blank)",
        reason: built.reason,
      });
      continue;
    }

    const write = { ...built.write, row: rowNumber };
    writes.push(write);
    previewRows.push({
      row: rowNumber,
      status: "ready",
      action: write.action,
      name: built.name,
    });
    if (write.action === "create") createCount += 1;
    else updateCount += 1;
  }

  return { ok: true, writes, previewRows, createCount, updateCount, skipCount };
}

export function parsePartyCsvText(
  csvText: string,
  kind: PartyCsvKind,
  existing: PartyCsvExisting[],
  access: PartyCsvAccess,
  opts?: { allowRental?: boolean },
): PartyCsvParseResult {
  const parsed = parseCsv(csvText);
  if (!parsed.ok) return parsed;
  return parsePartyCsvMatrix(parsed.headers, parsed.rows, kind, existing, access, opts);
}

function formatRentExportCell(value: number | null | undefined): string {
  if (value === null || value === undefined) return "";
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? String(n) : "";
}

export function partyToCsvRow(party: PartyCsvExisting, opts?: { includeRental?: boolean }): string[] {
  const base = [
    party.name,
    party.ntn ?? "",
    party.cnic ?? "",
    party.strn ?? "",
    party.registrationType ?? "",
    party.province ?? "",
    party.phone ?? "",
    party.address ?? "",
  ];
  if (!opts?.includeRental) return base;
  return [...base, party.houseNo ?? "", formatRentExportCell(party.monthlyRent)];
}

export function serializePartyCsv(parties: PartyCsvExisting[], opts?: { includeRental?: boolean }): string {
  return serializeCsv(
    [...partyCsvHeaders(opts?.includeRental)],
    parties.map((party) => partyToCsvRow(party, opts)),
  );
}

export function hashPartyCsvWrites(writes: PartyCsvWrite[]) {
  const canonical = writes.map((write) => ({
    row: write.row,
    action: write.action,
    id: write.id ?? null,
    data: write.data,
  }));
  return createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
}

export type PartyCsvTokenPayload = {
  v: 1;
  kind: PartyCsvKind;
  batchId: string;
  tenantId: string;
  userId: string;
  sha256: string;
  expiresAt: number;
  writes: PartyCsvWrite[];
};

export function buildPartyCsvTokenPayload(
  kind: PartyCsvKind,
  writes: PartyCsvWrite[],
  tenantId: string,
  userId: string,
  batchId: string,
): PartyCsvTokenPayload {
  return {
    v: 1,
    kind,
    batchId,
    tenantId,
    userId,
    sha256: hashPartyCsvWrites(writes),
    expiresAt: Date.now() + 15 * 60_000,
    writes,
  };
}

export type PartyCsvCommitResultRow = {
  row: number;
  status: "created" | "updated" | "failed";
  name: string;
  message?: string;
};

export type PartyCsvCommitResult = {
  created: number;
  updated: number;
  skipped: number;
  rows: PartyCsvCommitResultRow[];
};

export function partyCsvFilename(kind: PartyCsvKind) {
  return kind === "customer" ? "customers.csv" : "vendors.csv";
}

export function partyCsvRevalidatePath(kind: PartyCsvKind) {
  return kind === "customer" ? "/maintain/clients" : "/maintain/vendors";
}

export function partyCsvViewPermission(kind: PartyCsvKind): PermissionKey {
  return (kind === "customer" ? "maintain.customers.view" : "maintain.vendors.view") as PermissionKey;
}

export function partyCsvCreatePermission(kind: PartyCsvKind): PermissionKey {
  return (kind === "customer" ? "maintain.customers.create" : "maintain.vendors.create") as PermissionKey;
}

export function partyCsvUpdatePermission(kind: PartyCsvKind): PermissionKey {
  return (kind === "customer" ? "maintain.customers.update" : "maintain.vendors.update") as PermissionKey;
}
