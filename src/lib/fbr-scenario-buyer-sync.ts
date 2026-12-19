import { db } from "@/lib/db";
import { normalizeNtn } from "@/lib/format";
import { getScenarioBuyerProfile, type FbrSandboxBuyerProfile } from "@/lib/fbr-sandbox-buyers";
import type { Party } from "@/types/database";

async function findSandboxBuyerRow(tenantId: string, profile: FbrSandboxBuyerProfile) {
  if (profile.key === "registered" && profile.ntn) {
    const ntn = normalizeNtn(profile.ntn);
    const byNtn = await db.party.findFirst({
      where: { tenantId, kind: "customer", registrationType: "Registered", ntn },
    });
    if (byNtn) return byNtn;
    return db.party.findFirst({
      where: { tenantId, kind: "customer", registrationType: "Registered", name: profile.name },
    });
  }
  if (profile.key === "unregistered_with_cnic" && profile.cnic) {
    const byCnic = await db.party.findFirst({
      where: { tenantId, kind: "customer", registrationType: "Unregistered", cnic: profile.cnic },
    });
    if (byCnic) return byCnic;
    return db.party.findFirst({
      where: {
        tenantId,
        kind: "customer",
        registrationType: "Unregistered",
        name: profile.name,
        cnic: profile.cnic,
      },
    });
  }
  return db.party.findFirst({
    where: { tenantId, kind: "customer", name: profile.name },
  });
}

async function upsertSandboxBuyer(tenantId: string, profile: FbrSandboxBuyerProfile): Promise<Party> {
  const existing = await findSandboxBuyerRow(tenantId, profile);

  const data = {
    tenantId,
    kind: "customer" as const,
    name: profile.name,
    ntn: profile.ntn ? normalizeNtn(profile.ntn) : "",
    strn: profile.strn || "",
    cnic: profile.cnic || "",
    phone: profile.phone,
    address: profile.address,
    province: profile.province,
    registrationType: profile.registrationType,
  };

  if (existing) {
    return (await db.party.update({ where: { id: existing.id }, data })) as Party;
  }

  return (await db.party.create({ data })) as Party;
}

/** Attach the canonical sandbox buyer for `scenarioId` to the invoice before FBR validate/post. */
export async function syncDocumentScenarioBuyer(doc: {
  id: string;
  tenantId: string;
  partyId: string | null;
  scenarioId: string | null;
}): Promise<Party | null> {
  if (!doc.scenarioId?.trim()) return null;

  const profile = getScenarioBuyerProfile(doc.scenarioId);
  const party = await upsertSandboxBuyer(doc.tenantId, profile);

  if (doc.partyId !== party.id) {
    await db.document.update({ where: { id: doc.id }, data: { partyId: party.id } });
  }

  return party;
}
