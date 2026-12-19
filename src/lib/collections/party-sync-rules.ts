import { isFbrSandboxBuyerName } from "@/lib/fbr-sandbox-buyers";
import {
  formatCnicInputAsYouType,
  normalizeNtn,
  validateCnic,
  validateNtn,
} from "@/lib/format";
import { canonicalPhoneCandidate } from "@/lib/phone";
import { partyPhoneLengthIssue } from "@/lib/phone-pk";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type SyncPartyCandidate = {
  partyName: string;
  taxId?: string | null;
  contactPhone?: string | null;
  contactEmail?: string | null;
};

export type ExistingSyncParty = {
  id: string;
  kind: string;
  name: string;
  ntn?: string | null;
  cnic?: string | null;
  phone?: string | null;
  email?: string | null;
  registrationType?: string | null;
};

export type SplitTaxId = {
  ntn: string;
  cnic: string;
  registrationType: "Registered" | "Unregistered";
};

export type PlannedNewParty = {
  id: string;
  tenantId: string;
  kind: "customer";
  name: string;
  nameUr: string;
  ntn: string;
  cnic: string;
  strn: string;
  registrationType: "Registered" | "Unregistered";
  province: string;
  phone: string;
  email: string;
  address: string;
};

export type PlannedPartyEnrichment = {
  id: string;
  data: {
    phone?: string;
    email?: string;
    ntn?: string;
    cnic?: string;
    registrationType?: "Registered" | "Unregistered";
  };
};

export function normalizePartyNameKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

function ntnKey(ntn: string): string {
  const norm = normalizeNtn(ntn || "");
  return /[A-Za-z]/.test(norm) ? norm.toUpperCase() : norm;
}

function cnicDigits(cnic: string): string {
  return (cnic || "").replace(/\D/g, "");
}

function validEmail(raw: string | null | undefined): string {
  const email = (raw ?? "").trim();
  return email && EMAIL_RE.test(email) ? email.slice(0, 254) : "";
}

/**
 * Splits a Collections `taxId` (7-digit NTN or 13-digit CNIC) into Party's separate fields.
 * Blank or unparseable values default to Unregistered with blank tax fields.
 */
export function splitCollectionTaxId(raw: string | null | undefined): SplitTaxId {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) {
    return { ntn: "", cnic: "", registrationType: "Unregistered" };
  }
  const digits = trimmed.replace(/\D/g, "");
  if (/^[\d\s-]+$/.test(trimmed) && digits.length === 13 && validateCnic(digits)) {
    return {
      ntn: "",
      cnic: formatCnicInputAsYouType(digits),
      registrationType: "Unregistered",
    };
  }
  if (validateNtn(trimmed)) {
    return {
      ntn: normalizeNtn(trimmed),
      cnic: "",
      registrationType: "Registered",
    };
  }
  return { ntn: "", cnic: "", registrationType: "Unregistered" };
}

/**
 * Normalizes a Collections contact phone into an E.164 or valid PK landline format
 * guaranteed to pass `partyPhoneLengthIssue()` and `partySchema`.
 */
export function normalizeCollectionPhoneForParty(raw: string | null | undefined): string {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return "";
  const compact = canonicalPhoneCandidate(trimmed);

  let candidate = "";
  if (compact.startsWith("+")) {
    candidate = /^\+[1-9]\d{7,14}$/.test(compact) ? compact : "";
  } else if (/^92\d{10}$/.test(compact)) {
    candidate = `+${compact}`;
  } else if (/^03\d{9}$/.test(compact)) {
    candidate = `+92${compact.slice(1)}`;
  } else if (/^3\d{9}$/.test(compact)) {
    candidate = `+92${compact}`;
  } else if (/^05\d{8}$/.test(compact)) {
    candidate = `+966${compact.slice(1)}`;
  } else if (/^0\d{10}$/.test(compact)) {
    candidate = compact;
  } else if (/^[1-9]\d{7,14}$/.test(compact)) {
    candidate = `+${compact}`;
  }

  if (!candidate) return "";
  return partyPhoneLengthIssue(candidate) === null ? candidate : "";
}

export type CollectionPartyIndex = {
  byNameAndNtn: Map<string, ExistingSyncParty[]>;
  byNameAndCnic: Map<string, ExistingSyncParty[]>;
  byNameBlankTax: Map<string, ExistingSyncParty[]>;
  byNameAll: Map<string, ExistingSyncParty[]>;
};

function pushBucket(map: Map<string, ExistingSyncParty[]>, key: string, party: ExistingSyncParty) {
  const list = map.get(key);
  if (list) list.push(party);
  else map.set(key, [party]);
}

export function buildCollectionPartyIndex(parties: ExistingSyncParty[]): CollectionPartyIndex {
  const byNameAndNtn = new Map<string, ExistingSyncParty[]>();
  const byNameAndCnic = new Map<string, ExistingSyncParty[]>();
  const byNameBlankTax = new Map<string, ExistingSyncParty[]>();
  const byNameAll = new Map<string, ExistingSyncParty[]>();

  for (const party of parties) {
    if (party.kind !== "customer") continue;
    const nameKey = normalizePartyNameKey(party.name);
    if (!nameKey) continue;
    pushBucket(byNameAll, nameKey, party);
    const ntn = ntnKey(party.ntn ?? "");
    const cnic = cnicDigits(party.cnic ?? "");
    if (ntn) {
      pushBucket(byNameAndNtn, `${nameKey}|${ntn}`, party);
    } else if (cnic) {
      pushBucket(byNameAndCnic, `${nameKey}|${cnic}`, party);
    } else {
      pushBucket(byNameBlankTax, nameKey, party);
    }
  }

  return { byNameAndNtn, byNameAndCnic, byNameBlankTax, byNameAll };
}

export function addPartyToCollectionIndex(index: CollectionPartyIndex, party: ExistingSyncParty): void {
  if (party.kind !== "customer") return;
  const nameKey = normalizePartyNameKey(party.name);
  if (!nameKey) return;
  pushBucket(index.byNameAll, nameKey, party);
  const ntn = ntnKey(party.ntn ?? "");
  const cnic = cnicDigits(party.cnic ?? "");
  if (ntn) {
    pushBucket(index.byNameAndNtn, `${nameKey}|${ntn}`, party);
  } else if (cnic) {
    pushBucket(index.byNameAndCnic, `${nameKey}|${cnic}`, party);
  } else {
    pushBucket(index.byNameBlankTax, nameKey, party);
  }
}

/**
 * Matches a receivable/quotation party against existing customer `Party` rows.
 * Never merges two distinct people who share a name but carry different CNIC/NTNs.
 * Skips FBR sandbox buyer fixture names.
 */
export function matchCollectionParty(
  candidate: SyncPartyCandidate,
  index: CollectionPartyIndex,
): ExistingSyncParty | null {
  const trimmedName = candidate.partyName.trim();
  if (!trimmedName || isFbrSandboxBuyerName(trimmedName)) return null;

  const nameKey = normalizePartyNameKey(trimmedName);
  const split = splitCollectionTaxId(candidate.taxId);
  const ntn = split.ntn ? ntnKey(split.ntn) : "";
  const cnic = split.cnic ? cnicDigits(split.cnic) : "";

  if (ntn) {
    const exact = index.byNameAndNtn.get(`${nameKey}|${ntn}`) ?? [];
    if (exact.length > 0) return exact[0]!;
    const blank = index.byNameBlankTax.get(nameKey) ?? [];
    return blank.length === 1 ? blank[0]! : null;
  }

  if (cnic) {
    const exact = index.byNameAndCnic.get(`${nameKey}|${cnic}`) ?? [];
    if (exact.length > 0) return exact[0]!;
    const blank = index.byNameBlankTax.get(nameKey) ?? [];
    return blank.length === 1 ? blank[0]! : null;
  }

  const all = index.byNameAll.get(nameKey) ?? [];
  if (all.length === 1) return all[0]!;
  if (all.length > 1) {
    const phone = normalizeCollectionPhoneForParty(candidate.contactPhone);
    if (phone) {
      const phoneMatches = all.filter(
        (party) => normalizeCollectionPhoneForParty(party.phone) === phone,
      );
      if (phoneMatches.length === 1) return phoneMatches[0]!;
    }
    const blank = index.byNameBlankTax.get(nameKey) ?? [];
    if (blank.length === 1) return blank[0]!;
  }

  return null;
}

/**
 * Computes missing-only enrichment fields for an existing Party.
 * Never overwrites non-empty contact or tax data on the Party master.
 */
export function computePartyEnrichment(
  existing: ExistingSyncParty,
  candidate: SyncPartyCandidate,
): PlannedPartyEnrichment["data"] | null {
  const data: PlannedPartyEnrichment["data"] = {};
  const existingPhone = (existing.phone ?? "").trim();
  const nextPhone = normalizeCollectionPhoneForParty(candidate.contactPhone);
  if (!existingPhone && nextPhone) {
    data.phone = nextPhone;
  }

  const existingEmail = (existing.email ?? "").trim();
  const nextEmail = validEmail(candidate.contactEmail);
  if (!existingEmail && nextEmail) {
    data.email = nextEmail;
  }

  const hasTaxId = Boolean((existing.ntn ?? "").trim() || (existing.cnic ?? "").trim());
  if (!hasTaxId) {
    const split = splitCollectionTaxId(candidate.taxId);
    if (split.ntn) {
      data.ntn = split.ntn;
      data.registrationType = "Registered";
    } else if (split.cnic) {
      data.cnic = split.cnic;
    }
  }

  return Object.keys(data).length > 0 ? data : null;
}

function mergeEnrichedParty(
  party: ExistingSyncParty,
  patch: PlannedPartyEnrichment["data"],
): void {
  if (patch.phone !== undefined) party.phone = patch.phone;
  if (patch.email !== undefined) party.email = patch.email;
  if (patch.ntn !== undefined) party.ntn = patch.ntn;
  if (patch.cnic !== undefined) party.cnic = patch.cnic;
  if (patch.registrationType !== undefined) party.registrationType = patch.registrationType;
}

/**
 * Plans Party creates and blank-field enrichments for a batch of Collections rows
 * (e.g. Bulk Import) with intra-batch deduplication.
 */
export function planBatchCollectionParties(
  candidates: SyncPartyCandidate[],
  existingParties: ExistingSyncParty[],
  tenantId: string,
  makeId: () => string = () => crypto.randomUUID(),
): {
  partyIds: (string | null)[];
  newParties: PlannedNewParty[];
  enrichUpdates: PlannedPartyEnrichment[];
} {
  const working: ExistingSyncParty[] = existingParties.map((p) => ({ ...p }));
  const index = buildCollectionPartyIndex(working);
  const newParties: PlannedNewParty[] = [];
  const newPartyById = new Map<string, PlannedNewParty>();
  const enrichMap = new Map<string, PlannedPartyEnrichment["data"]>();
  const partyIds: (string | null)[] = [];

  for (const candidate of candidates) {
    const trimmedName = candidate.partyName.trim();
    if (!trimmedName || isFbrSandboxBuyerName(trimmedName)) {
      partyIds.push(null);
      continue;
    }

    const matched = matchCollectionParty(candidate, index);
    if (matched) {
      partyIds.push(matched.id);
      const patch = computePartyEnrichment(matched, candidate);
      if (patch) {
        mergeEnrichedParty(matched, patch);
        // Re-index if blank-tax row just acquired NTN/CNIC so later rows see it.
        if (patch.ntn || patch.cnic) {
          addPartyToCollectionIndex(index, matched);
        }
        const plannedNew = newPartyById.get(matched.id);
        if (plannedNew) {
          mergeEnrichedParty(plannedNew, patch);
        } else {
          const prev = enrichMap.get(matched.id) ?? {};
          enrichMap.set(matched.id, { ...prev, ...patch });
        }
      }
      continue;
    }

    const split = splitCollectionTaxId(candidate.taxId);
    const created: PlannedNewParty = {
      id: makeId(),
      tenantId,
      kind: "customer",
      name: trimmedName,
      nameUr: "",
      ntn: split.ntn,
      cnic: split.cnic,
      strn: "",
      registrationType: split.registrationType,
      province: "",
      phone: normalizeCollectionPhoneForParty(candidate.contactPhone),
      email: validEmail(candidate.contactEmail),
      address: "",
    };
    newParties.push(created);
    newPartyById.set(created.id, created);
    const indexedCopy: ExistingSyncParty = { ...created };
    addPartyToCollectionIndex(index, indexedCopy);
    partyIds.push(created.id);
  }

  const enrichUpdates: PlannedPartyEnrichment[] = [...enrichMap.entries()].map(([id, data]) => ({
    id,
    data,
  }));

  return { partyIds, newParties, enrichUpdates };
}

export type PartySnapshotForSync = {
  id: string;
  name: string;
  phone?: string | null;
  email?: string | null;
  ntn?: string | null;
  cnic?: string | null;
  /** Contact person. Left undefined by callers that did not load it, which means "no change". */
  contactName?: string | null;
};

export type OpenReceivableSyncPatch = {
  partyName?: string;
  contactName?: string;
  contactPhone?: string;
  contactEmail?: string;
  taxId?: string;
};

function primaryTaxIdOfParty(party: PartySnapshotForSync): string {
  const ntn = (party.ntn ?? "").trim();
  if (ntn) return normalizeNtn(ntn);
  const cnicDigitsOnly = (party.cnic ?? "").replace(/\D/g, "");
  if (cnicDigitsOnly.length === 13) return formatCnicInputAsYouType(cnicDigitsOnly);
  return (party.cnic ?? "").trim();
}

/**
 * Computes which Collections fields changed when a customer `Party` is updated in Maintain.
 * Returns null when only FBR/address fields (`address`, `province`, `strn`, `nameUr`) changed.
 */
export function computeReceivablePatchFromPartyUpdate(
  before: PartySnapshotForSync,
  after: PartySnapshotForSync,
): OpenReceivableSyncPatch | null {
  const patch: OpenReceivableSyncPatch = {};

  const beforeName = before.name.trim();
  const afterName = after.name.trim();
  if (afterName && beforeName !== afterName) {
    patch.partyName = afterName;
  }

  const beforePhoneRaw = (before.phone ?? "").trim();
  const afterPhoneRaw = (after.phone ?? "").trim();
  if (beforePhoneRaw !== afterPhoneRaw) {
    const normAfter = normalizeCollectionPhoneForParty(afterPhoneRaw);
    patch.contactPhone = normAfter || afterPhoneRaw;
  }

  const beforeEmail = (before.email ?? "").trim();
  const afterEmail = (after.email ?? "").trim();
  if (beforeEmail !== afterEmail) {
    patch.contactEmail = afterEmail;
  }

  if (before.contactName !== undefined && after.contactName !== undefined) {
    const beforeContact = (before.contactName ?? "").trim();
    const afterContact = (after.contactName ?? "").trim();
    if (beforeContact !== afterContact) patch.contactName = afterContact;
  }

  const beforeTax = primaryTaxIdOfParty(before);
  const afterTax = primaryTaxIdOfParty(after);
  if (beforeTax !== afterTax) {
    patch.taxId = afterTax;
  }

  return Object.keys(patch).length > 0 ? patch : null;
}
