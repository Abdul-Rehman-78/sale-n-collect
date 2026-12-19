import { normalizeNtn } from "@/lib/format";
import { isFbrSandboxBuyerName } from "@/lib/fbr-sandbox-buyers";

export type PartyIdentityFields = {
  id: string;
  kind: string;
  name: string;
  ntn?: string;
  cnic?: string;
  registrationType?: string;
};

function partyIdentityKey(p: PartyIdentityFields) {
  const name = p.name.trim().toLowerCase();
  const ntn = normalizeNtn(p.ntn || "");
  const cnic = (p.cnic || "").replace(/\D/g, "");
  const reg = (p.registrationType || "").trim().toLowerCase();
  return `${p.kind}|${name}|${ntn}|${cnic}|${reg}`;
}

function pickCanonicalParty<T extends PartyIdentityFields>(group: T[], preferId?: string): T {
  if (preferId) {
    const preferred = group.find((row) => row.id === preferId);
    if (preferred) return preferred;
  }
  return [...group].sort((a, b) => {
    const ntnScore = (normalizeNtn(b.ntn || "").length > 0 ? 1 : 0) - (normalizeNtn(a.ntn || "").length > 0 ? 1 : 0);
    if (ntnScore !== 0) return ntnScore;
    return a.id.localeCompare(b.id);
  })[0];
}

/** Collapse duplicate customer/vendor rows (same identity) to one option per dropdown entry. */
export function dedupeParties<T extends PartyIdentityFields>(parties: T[], preferId?: string): T[] {
  const groups = new Map<string, T[]>();
  for (const party of parties) {
    const key = partyIdentityKey(party);
    const bucket = groups.get(key) ?? [];
    bucket.push(party);
    groups.set(key, bucket);
  }
  const canonical = [...groups.values()].map((group) => pickCanonicalParty(group, preferId));
  return canonical.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
}

/** Map a party id to the canonical row when duplicates exist in `parties`. */
export function findPartyById<T extends { id: string }>(parties: T[], partyId?: string | null): T | undefined {
  if (!partyId) return undefined;
  return parties.find((row) => row.id === partyId);
}

export function resolveCanonicalPartyId<T extends PartyIdentityFields>(parties: T[], partyId: string): string {
  if (!partyId) return partyId;
  const party = parties.find((row) => row.id === partyId);
  if (!party) return partyId;
  const key = partyIdentityKey(party);
  const group = parties.filter((row) => partyIdentityKey(row) === key);
  return pickCanonicalParty(group, partyId).id;
}

/** Hide PRAL sandbox fixture customers from production admin/staff pickers and customer master. */
export function filterPartiesForDocumentEditor<T extends PartyIdentityFields>(
  parties: T[],
  includeSandboxCustomers: boolean,
  alwaysIncludePartyIds?: string[],
): T[] {
  const keep = new Set(alwaysIncludePartyIds?.filter(Boolean) ?? []);
  if (includeSandboxCustomers) return parties;
  return parties.filter(
    (p) => p.kind !== "customer" || keep.has(p.id) || !isFbrSandboxBuyerName(p.name),
  );
}
