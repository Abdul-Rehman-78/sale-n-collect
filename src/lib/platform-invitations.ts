import crypto from "node:crypto";
import { getPlatformSetting, setPlatformSetting } from "@/lib/app-settings";
import { getPlatformSettings } from "@/lib/platform-settings";
import { nowIso } from "@/lib/format";

export const INVITATION_QUEUE_KEY = "platform_company_invitations";

export type CompanyInvitation = {
  id: string;
  /** Hash of the token — the raw token only ever lives in the link. */
  tokenHash: string;
  email: string;
  companyName: string;
  note?: string;
  createdAt: string;
  createdBy: string;
  expiresAt: string;
  status: "pending" | "accepted" | "revoked";
  acceptedAt?: string;
  tenantId?: string;
};

/** Invitation without the fields that must never reach the browser. */
export type CompanyInvitationView = Omit<CompanyInvitation, "tokenHash">;

function hashToken(token: string) {
  return crypto.createHash("sha256").update(token.trim()).digest("hex");
}

export function publicInvitation(row: CompanyInvitation): CompanyInvitationView {
  const { tokenHash: _tokenHash, ...rest } = row;
  return rest;
}

async function readAll(): Promise<CompanyInvitation[]> {
  const raw = await getPlatformSetting(INVITATION_QUEUE_KEY);
  if (!raw) return [];
  try {
    const rows = JSON.parse(raw) as CompanyInvitation[];
    return Array.isArray(rows) ? rows : [];
  } catch {
    return [];
  }
}

async function writeAll(rows: CompanyInvitation[]) {
  await setPlatformSetting(INVITATION_QUEUE_KEY, JSON.stringify(rows));
}

export async function listInvitations(): Promise<CompanyInvitation[]> {
  return readAll();
}

export async function createInvitation(input: {
  email: string;
  companyName: string;
  note?: string;
  createdBy: string;
}) {
  const { invitationExpiryHours } = await getPlatformSettings();
  const token = crypto.randomBytes(24).toString("base64url");
  const expiresAt = new Date(Date.now() + invitationExpiryHours * 60 * 60 * 1000).toISOString();

  const invitation: CompanyInvitation = {
    id: `inv_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
    tokenHash: hashToken(token),
    email: input.email.trim().toLowerCase(),
    companyName: input.companyName.trim(),
    note: input.note?.trim() || undefined,
    createdAt: nowIso(),
    createdBy: input.createdBy,
    expiresAt,
    status: "pending",
  };

  const rows = await readAll();
  rows.unshift(invitation);
  await writeAll(rows);

  // The raw token is returned once so the superadmin can copy the link.
  return { invitation, token };
}

export async function revokeInvitation(id: string) {
  const rows = await readAll();
  const idx = rows.findIndex((r) => r.id === id);
  if (idx < 0) return null;
  if (rows[idx].status === "accepted") return rows[idx];
  rows[idx] = { ...rows[idx], status: "revoked" };
  await writeAll(rows);
  return rows[idx];
}

export type InvitationLookup =
  | { ok: true; invitation: CompanyInvitation }
  | { ok: false; reason: "not_found" | "revoked" | "accepted" | "expired" };

export async function findUsableInvitation(token: string): Promise<InvitationLookup> {
  if (!token?.trim()) return { ok: false, reason: "not_found" };

  const hash = hashToken(token);
  const rows = await readAll();
  const invitation = rows.find((r) => r.tokenHash === hash);

  if (!invitation) return { ok: false, reason: "not_found" };
  if (invitation.status === "revoked") return { ok: false, reason: "revoked" };
  if (invitation.status === "accepted") return { ok: false, reason: "accepted" };
  if (new Date(invitation.expiresAt).getTime() < Date.now()) return { ok: false, reason: "expired" };

  return { ok: true, invitation };
}

/** Burn the one-time link once the company has been created. */
export async function markInvitationAccepted(id: string, tenantId: string) {
  const rows = await readAll();
  const idx = rows.findIndex((r) => r.id === id);
  if (idx < 0) return;
  rows[idx] = { ...rows[idx], status: "accepted", acceptedAt: nowIso(), tenantId };
  await writeAll(rows);
}

export function invitationStatusMessage(reason: Exclude<InvitationLookup, { ok: true }>["reason"]) {
  switch (reason) {
    case "revoked":
      return "This registration link was revoked. Ask the platform team for a new link.";
    case "accepted":
      return "This registration link has already been used. Sign in instead.";
    case "expired":
      return "This registration link has expired. Ask the platform team for a new link.";
    default:
      return "This registration link is not valid. Check the link or ask for a new one.";
  }
}
