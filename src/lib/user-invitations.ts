import { parseUserTags } from "@/lib/user-tags";
import "server-only";

import crypto from "node:crypto";
import { getPlatformSettings } from "@/lib/platform-settings";
import { getSupabase } from "@/lib/supabase/server";
import { nowIso } from "@/lib/format";
import { runUnscoped } from "@/lib/tenant-scope";

const TABLE = "UserInvitation";

export type UserInvitationRole = "admin" | "staff";
export type UserInvitationStatus = "pending" | "accepted" | "revoked";

export type UserInvitationRow = {
  id: string;
  tenantId: string;
  email: string;
  role: UserInvitationRole;
  department?: string;
  roleTags?: string[];
  tokenHash: string;
  status: UserInvitationStatus;
  /** E.164 mobile number for WhatsApp copies, or null. */
  phone: string | null;
  expiresAt: string;
  invitedBy: string;
  acceptedAt?: string | null;
  /** Module ids applied to a staff member on accept. Empty or absent = default staff access. */
  moduleIds?: string[];
  createdAt: string;
  updatedAt: string;
};

export type UserInvitationView = Omit<UserInvitationRow, "tokenHash" | "phone"> & {
  /** Optional so list mappers that omit it still typecheck. */
  phone?: string | null;
  companyName?: string;
  expired?: boolean;
};

function hashToken(token: string) {
  return crypto.createHash("sha256").update(token.trim()).digest("hex");
}

function newId() {
  return crypto.randomUUID();
}

function formatDbError(error: { message?: string; code?: string }) {
  return new Error(error.message || error.code || "Invitation request failed");
}

export function invitationStatusMessage(
  reason: "not_found" | "revoked" | "accepted" | "expired" | "company_inactive",
) {
  switch (reason) {
    case "revoked":
      return "This invitation was revoked. Ask your company admin for a new link.";
    case "accepted":
      return "This invitation has already been used. Sign in instead.";
    case "expired":
      return "This invitation has expired. Ask your company admin for a new link.";
    case "company_inactive":
      return "This company is not active. Contact Amekit Sales and Collect support.";
    default:
      return "This invitation link is not valid. Check the link or ask for a new one.";
  }
}

export type InvitationLookup =
  | { ok: true; invitation: UserInvitationRow }
  | { ok: false; reason: "not_found" | "revoked" | "accepted" | "expired" };

export async function findUsableUserInvitation(token: string): Promise<InvitationLookup> {
  if (!token?.trim()) return { ok: false, reason: "not_found" };

  const hash = hashToken(token);
  return runUnscoped(async () => {
    const { data, error } = await getSupabase()
      .from(TABLE)
      .select("*")
      .eq("tokenHash", hash)
      .maybeSingle();

    if (error) throw formatDbError(error);
    const invitation = data as UserInvitationRow | null;
    if (!invitation) return { ok: false, reason: "not_found" };
    if (invitation.status === "revoked") return { ok: false, reason: "revoked" };
    if (invitation.status === "accepted") return { ok: false, reason: "accepted" };
    if (new Date(invitation.expiresAt).getTime() < Date.now()) {
      return { ok: false, reason: "expired" };
    }
    return { ok: true, invitation };
  });
}

export async function listUserInvitationsForTenant(tenantId: string): Promise<UserInvitationRow[]> {
  const { data, error } = await getSupabase()
    .from(TABLE)
    .select("*")
    .eq("tenantId", tenantId.trim())
    .order("createdAt", { ascending: false });

  if (error) throw formatDbError(error);
  return (data ?? []) as UserInvitationRow[];
}

export async function listAllUserInvitations(): Promise<UserInvitationRow[]> {
  return runUnscoped(async () => {
    const { data, error } = await getSupabase()
      .from(TABLE)
      .select("*")
      .order("createdAt", { ascending: false });

    if (error) throw formatDbError(error);
    return (data ?? []) as UserInvitationRow[];
  });
}

export async function findPendingInvitation(tenantId: string, email: string) {
  const normalized = email.trim().toLowerCase();
  const { data, error } = await getSupabase()
    .from(TABLE)
    .select("*")
    .eq("tenantId", tenantId.trim())
    .eq("email", normalized)
    .eq("status", "pending")
    .maybeSingle();

  if (error) throw formatDbError(error);
  return (data as UserInvitationRow | null) ?? null;
}

export type CreateUserInvitationResult = {
  invitation: UserInvitationRow;
  token: string;
};

export async function createUserInvitation(input: {
  tenantId: string;
  email: string;
  role: UserInvitationRole;
  department?: string;
  roleTags?: string[];
  invitedBy: string;
  /** E.164 mobile (already validated by the caller) or null/omitted. */
  phone?: string | null;
  /** Staff module ids (already validated against the plan by the caller). */
  moduleIds?: string[];
}) {
  const tags = parseUserTags(input);
  if (!tags.ok) throw new Error(tags.message);
  const { invitationExpiryHours } = await getPlatformSettings();
  const token = crypto.randomBytes(24).toString("base64url");
  const now = nowIso();
  const expiresAt = new Date(
    Date.now() + invitationExpiryHours * 60 * 60 * 1000,
  ).toISOString();

  const row: UserInvitationRow = {
    ...tags.tags,
    id: newId(),
    tenantId: input.tenantId.trim(),
    email: input.email.trim().toLowerCase(),
    role: input.role,
    tokenHash: hashToken(token),
    status: "pending",
    phone: input.phone?.trim() || null,
    expiresAt,
    invitedBy: input.invitedBy.trim(),
    acceptedAt: null,
    // Only sent when set, so invitations keep working before the moduleIds column exists.
    ...(input.moduleIds?.length ? { moduleIds: input.moduleIds } : {}),
    createdAt: now,
    updatedAt: now,
  };

  const { error } = await getSupabase().from(TABLE).insert(row);
  if (error) throw formatDbError(error);

  return { invitation: row, token } satisfies CreateUserInvitationResult;
}

export async function rotateUserInvitationToken(id: string) {
  const { invitationExpiryHours } = await getPlatformSettings();
  const token = crypto.randomBytes(24).toString("base64url");
  const expiresAt = new Date(
    Date.now() + invitationExpiryHours * 60 * 60 * 1000,
  ).toISOString();
  const now = nowIso();

  // Only token/expiry/status fields. `phone` must survive a resend, so do not add it here.
  const { data, error } = await getSupabase()
    .from(TABLE)
    .update({
      tokenHash: hashToken(token),
      expiresAt,
      status: "pending",
      updatedAt: now,
    })
    .eq("id", id)
    .select("*")
    .maybeSingle();

  if (error) throw formatDbError(error);
  if (!data) return null;

  return { invitation: data as UserInvitationRow, token };
}

export async function revokeUserInvitation(id: string) {
  const now = nowIso();
  const { data, error } = await getSupabase()
    .from(TABLE)
    .update({ status: "revoked", updatedAt: now })
    .eq("id", id)
    .select("*")
    .maybeSingle();

  if (error) throw formatDbError(error);
  return (data as UserInvitationRow | null) ?? null;
}

export async function markUserInvitationAccepted(id: string) {
  const now = nowIso();
  const { error } = await getSupabase()
    .from(TABLE)
    .update({ status: "accepted", acceptedAt: now, updatedAt: now })
    .eq("id", id);

  if (error) throw formatDbError(error);
}
