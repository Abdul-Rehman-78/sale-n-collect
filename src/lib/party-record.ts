import type { Party } from "@/types/database";

export type PartyRecord = {
  id: string;
  name: string;
  nameUr: string;
  /** Contact person to address on invoices ("Attention: ..."). */
  contactName: string;
  kind: string;
  ntn: string;
  strn: string;
  phone: string;
  email: string;
  /** Extra addresses after the primary `email`. */
  additionalEmails?: string[];
  /** Copy-to (CC) addresses. */
  ccEmails?: string[];
  address: string;
  registrationType: string;
  cnic: string;
  province: string;
  /** Electricity tariff category (utility-bill templates auto-fill from it). */
  tariffCategory?: string;
  /** House number / property number printed on electricity and rental bills. */
  houseNo?: string;
  /** Electricity meter number and type as one value, e.g. "201803163405 ,3/P". */
  meterNo?: string;
  /** Default monthly rent for clients when the Monthly Rental Bill template is enabled. */
  monthlyRent?: number | null;
};

function parseMonthlyRent(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = typeof value === "number" ? value : Number(String(value).replace(/,/g, "").trim());
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export function partyRecordFromRow(party: Party): PartyRecord {
  return {
    id: party.id,
    name: party.name,
    nameUr: party.nameUr ?? "",
    contactName: party.contactName ?? "",
    kind: party.kind,
    ntn: party.ntn,
    strn: party.strn,
    phone: party.phone,
    email: party.email ?? "",
    additionalEmails: party.additionalEmails ?? [],
    ccEmails: party.ccEmails ?? [],
    address: party.address,
    registrationType: party.registrationType,
    cnic: party.cnic,
    province: party.province,
    tariffCategory: party.tariffCategory ?? "",
    houseNo: party.houseNo ?? "",
    meterNo: party.meterNo ?? "",
    monthlyRent: parseMonthlyRent(party.monthlyRent),
  };
}
