import "server-only";

import { db } from "@/lib/db";
import { isFbrSandboxBuyerName } from "@/lib/fbr-sandbox-buyers";
import { listAllTenantParties } from "@/lib/lookups";
import {
  computePartyEnrichment,
  computeReceivablePatchFromPartyUpdate,
  matchCollectionParty,
  buildCollectionPartyIndex,
  normalizeCollectionPhoneForParty,
  planBatchCollectionParties,
  splitCollectionTaxId,
  type ExistingSyncParty,
  type PartySnapshotForSync,
  type SyncPartyCandidate,
} from "@/lib/collections/party-sync-rules";

const PARTY_SYNC_SELECT = "id,kind,name,ntn,cnic,phone,email,registrationType";
const ENRICH_CONCURRENCY = 10;

async function applyEnrichments(
  updates: { id: string; data: Record<string, string> }[],
): Promise<void> {
  for (let i = 0; i < updates.length; i += ENRICH_CONCURRENCY) {
    await Promise.all(
      updates.slice(i, i + ENRICH_CONCURRENCY).map((entry) =>
        db.party.update({ where: { id: entry.id }, data: entry.data }).catch(() => undefined),
      ),
    );
  }
}

/**
 * Ensures a single Collections entry (receivable or standalone quotation) is linked to a customer
 * `Party` row. Uses `explicitPartyId` when valid, else matches by `(name + taxId)` or creates
 * a new customer `Party`. Blank fields on the matched `Party` are optionally filled from input.
 */
export async function ensureCollectionClientParty(input: {
  tenantId: string;
  partyId?: string | null;
  partyName: string;
  taxId?: string | null;
  contactPhone?: string | null;
  contactEmail?: string | null;
  allowEnrich?: boolean;
}): Promise<{ partyId: string | null; created: boolean; enriched: boolean }> {
  const trimmedName = input.partyName.trim();
  if (!trimmedName || isFbrSandboxBuyerName(trimmedName)) {
    return { partyId: null, created: false, enriched: false };
  }

  const candidate: SyncPartyCandidate = {
    partyName: trimmedName,
    taxId: input.taxId,
    contactPhone: input.contactPhone,
    contactEmail: input.contactEmail,
  };

  if (input.partyId) {
    const existing = (await db.party.findFirst({
      where: { id: input.partyId, tenantId: input.tenantId, kind: "customer" },
      select: PARTY_SYNC_SELECT,
    })) as ExistingSyncParty | null;

    if (existing) {
      let enriched = false;
      if (input.allowEnrich !== false) {
        const patch = computePartyEnrichment(existing, candidate);
        if (patch) {
          await db.party.update({ where: { id: existing.id }, data: patch }).catch(() => undefined);
          enriched = true;
        }
      }
      return { partyId: existing.id, created: false, enriched };
    }
  }

  const customers = (await listAllTenantParties({
    kind: "customer",
    select: PARTY_SYNC_SELECT,
  })) as ExistingSyncParty[];

  const matched = matchCollectionParty(candidate, buildCollectionPartyIndex(customers));
  if (matched) {
    let enriched = false;
    if (input.allowEnrich !== false) {
      const patch = computePartyEnrichment(matched, candidate);
      if (patch) {
        await db.party.update({ where: { id: matched.id }, data: patch }).catch(() => undefined);
        enriched = true;
      }
    }
    return { partyId: matched.id, created: false, enriched };
  }

  const split = splitCollectionTaxId(input.taxId);
  const phone = normalizeCollectionPhoneForParty(input.contactPhone);
  const emailRaw = (input.contactEmail ?? "").trim();
  const email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailRaw) ? emailRaw.slice(0, 254) : "";

  const created = await db.party.create({
    data: {
      tenantId: input.tenantId,
      kind: "customer",
      name: trimmedName,
      nameUr: "",
      ntn: split.ntn,
      cnic: split.cnic,
      strn: "",
      registrationType: split.registrationType,
      province: "",
      phone,
      email,
      address: "",
    },
  });

  return { partyId: created.id, created: true, enriched: false };
}

/**
 * Batch version of `ensureCollectionClientParty` for Bulk Import (1 paged read + 1 createMany).
 */
export async function ensureBatchCollectionClientParties(
  candidates: SyncPartyCandidate[],
  tenantId: string,
): Promise<{ partyIds: (string | null)[]; createdCount: number; enrichedCount: number }> {
  if (!candidates.length) {
    return { partyIds: [], createdCount: 0, enrichedCount: 0 };
  }

  const existing = (await listAllTenantParties({
    kind: "customer",
    select: PARTY_SYNC_SELECT,
  })) as ExistingSyncParty[];

  const plan = planBatchCollectionParties(candidates, existing, tenantId);

  if (plan.newParties.length > 0) {
    await db.party.createMany({ data: plan.newParties });
  }
  if (plan.enrichUpdates.length > 0) {
    await applyEnrichments(plan.enrichUpdates);
  }

  return {
    partyIds: plan.partyIds,
    createdCount: plan.newParties.length,
    enrichedCount: plan.enrichUpdates.length,
  };
}

/**
 * Propagates changed contact/identity fields from Maintain → Clients onto open linked
 * `Receivable` rows (`status NOT IN ('paid', 'written_off')`) and active standalone quotations.
 * Historical paid/written-off receivables stay untouched.
 */
export async function syncUpdatedPartyToOpenReceivables(
  tenantId: string,
  before: PartySnapshotForSync,
  after: PartySnapshotForSync,
): Promise<number> {
  const patch = computeReceivablePatchFromPartyUpdate(before, after);
  if (!patch) return 0;

  const now = new Date().toISOString();
  const openRows = await db.receivable.findMany({
    where: {
      tenantId,
      partyId: before.id,
      deletedAt: null,
      status: { notIn: ["paid", "written_off"] },
    },
    select: "id",
  });

  if (openRows.length > 0) {
    await db.receivable.updateMany({
      where: {
        tenantId,
        partyId: before.id,
        deletedAt: null,
        status: { notIn: ["paid", "written_off"] },
      },
      data: { ...patch, updatedAt: now },
    });
  }

  if (patch.partyName) {
    await db.collectionInvoice
      .updateMany({
        where: {
          tenantId,
          partyId: before.id,
          type: "quotation",
          status: { not: "void" },
        },
        data: { partyName: patch.partyName, updatedAt: now },
      })
      .catch(() => undefined);
  }

  return openRows.length;
}
