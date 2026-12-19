"use server";

import { meterCpu } from "@/lib/cpu-meter";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireTenantId } from "@/lib/tenant-scope";
import { documentActionKey } from "@/lib/permissions/document-actions";
import { hasPermission } from "@/lib/permissions/require";
import {
  guardPermission,
  requireSessionPermissions,
} from "@/lib/permissions/session-guard";
import { normalizeNtn } from "@/lib/format";
import {
  FBR_SANDBOX_BUYERS,
  getScenarioBuyerProfile,
  type FbrSandboxBuyerProfile,
} from "@/lib/fbr-sandbox-buyers";
import type { PartyRecord } from "@/actions/parties";

function toPartyRecord(party: {
  id: string;
  name: string;
  nameUr?: string;
  kind: string;
  ntn: string;
  strn: string;
  phone: string;
  email?: string | null;
  address: string;
  registrationType: string;
  cnic: string;
  province: string;
}): PartyRecord {
  return {
    id: party.id,
    name: party.name,
    nameUr: party.nameUr ?? "",
    contactName: "",
    kind: party.kind,
    ntn: party.ntn,
    strn: party.strn,
    phone: party.phone,
    email: party.email ?? "",
    address: party.address,
    registrationType: party.registrationType,
    cnic: party.cnic || "",
    province: party.province || "",
  };
}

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

async function upsertSandboxBuyer(tenantId: string, profile: FbrSandboxBuyerProfile): Promise<PartyRecord> {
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
    const updated = await db.party.update({ where: { id: existing.id }, data });
    return toPartyRecord(updated);
  }

  const created = await db.party.create({ data });
  return toPartyRecord(created);
}

const FISCALIZE_DOC_TYPES = ["sale_invoice", "sale_invoice_nontax", "sale_return"] as const;

function assertCanFiscalize(
  permissions: Awaited<ReturnType<typeof requireSessionPermissions>>["permissions"],
) {
  const allowed = FISCALIZE_DOC_TYPES.some((type) =>
    hasPermission(documentActionKey(type, "fiscalize"), permissions),
  );
  if (!allowed) {
    guardPermission(documentActionKey("sale_invoice", "fiscalize"), permissions);
  }
}

/** Ensure both canonical sandbox buyers exist for the logged-in tenant. */
export async function ensureFbrSandboxBuyers(): Promise<{
  registered: PartyRecord;
  unregistered: PartyRecord;
  unregisteredWithCnic: PartyRecord;
}> {
  const { permissions } = await requireSessionPermissions();
  assertCanFiscalize(permissions);
  const tenantId = await requireTenantId("Party");
  const [registered, unregistered, unregisteredWithCnic] = await Promise.all([
    upsertSandboxBuyer(tenantId, FBR_SANDBOX_BUYERS.registered),
    upsertSandboxBuyer(tenantId, FBR_SANDBOX_BUYERS.unregistered),
    upsertSandboxBuyer(tenantId, FBR_SANDBOX_BUYERS.unregistered_with_cnic),
  ]);
  revalidatePath("/docs", "layout");
  return { registered, unregistered, unregisteredWithCnic };
}

/** Create or update the customer that matches the selected sandbox scenario (SN001 → registered buyer, SN002 → unregistered, etc.). */
async function ensureFbrScenarioBuyerImpl(scenarioId: string): Promise<PartyRecord> {
  const { permissions } = await requireSessionPermissions();
  assertCanFiscalize(permissions);
  const profile = getScenarioBuyerProfile(scenarioId);
  const tenantId = await requireTenantId("Party");
  const party = await upsertSandboxBuyer(tenantId, profile);
  revalidatePath("/docs", "layout");
  return party;
}

// CPU audit #7 (P1): every editor action reports its own cost.
export async function ensureFbrScenarioBuyer(...args: Parameters<typeof ensureFbrScenarioBuyerImpl>): ReturnType<typeof ensureFbrScenarioBuyerImpl> {
  return meterCpu("action:fbr-scenario-buyers.ensureFbrScenarioBuyer", () => ensureFbrScenarioBuyerImpl(...args));
}
