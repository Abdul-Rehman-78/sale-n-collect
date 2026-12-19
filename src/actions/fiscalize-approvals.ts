"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { db } from "@/lib/db";
import { resolveCompanyForTenant } from "@/lib/company-context";
import { fiscalizeInvoice } from "@/lib/fbr";
import { isRentalBillTemplateId } from "@/lib/invoice-templates/utility-bill/config";
import { approverUserIds, FISCALIZE_DECISION_NOTIFICATION_KINDS, FISCALIZE_KEY, markApprovalUsed, freshInvoicePermissions, gateFiscalize } from "@/lib/fiscalize-approval";
import { audit } from "@/lib/posting";
import { notify } from "@/lib/notifications";
import { invalidatePendingApprovalCounts } from "@/lib/approval-count-cache";
import { invalidateUnreadCount } from "@/lib/notification-count-cache";
import { canApproveSaleInvoices } from "@/lib/permissions/invoice-approval-access";
import { documentActionKey } from "@/lib/permissions/document-actions";
import { guardPermission, requireSessionPermissions } from "@/lib/permissions/session-guard";
import { requireTenantId, runUnscoped } from "@/lib/tenant-scope";
import { getAvatarChoicesForUsers, getAvatarStylesForUsers, getUserProfile } from "@/lib/user-profile";
import type { AvatarChoice } from "@/lib/avatar-choice";
import { DEFAULT_AVATAR_STYLE, type AvatarStyleId } from "@/lib/avatar-styles";
import { nowIso } from "@/lib/format";
import { sendFiscalizeReviewDecidedWhatsApp, sendFiscalizeReviewRequestedWhatsApp } from "@/lib/whatsapp/client";
import type { FiscalizeApproval } from "@/types/database";
import { FISCALIZE_AUDIT_ENTITY, type ApprovalThreadEvent } from "@/lib/fiscalize-thread";
import { loadFiscalizeThreads } from "@/lib/fiscalize-thread-server";
import { warmErpDocumentPdf } from "@/lib/whatsapp/inbox/dynamic-attachment";

/** Best-effort WhatsApp alert. Never lets a notification failure affect the approval result. */
async function notifyFiscalizeReviewRequested(args: {
  tenantId: string;
  approvalId: string;
  assigneeId: string;
  requesterName: string;
  invoiceNumber: string;
}) {
  try {
    const [profile, company] = await Promise.all([
      getUserProfile(args.assigneeId),
      resolveCompanyForTenant(args.tenantId),
    ]);
    const result = await sendFiscalizeReviewRequestedWhatsApp({
      phone: profile.phone,
      requesterName: args.requesterName,
      invoiceNumber: args.invoiceNumber,
      companyName: company?.name ?? "",
      approvalId: args.approvalId,
      tenantId: args.tenantId,
    });
    if (result.status !== "sent") return;
    await runUnscoped(() => db.fiscalizeApproval.updateMany({
      where: { id: args.approvalId, tenantId: args.tenantId, requestWhatsappSentAt: null },
      data: { requestWhatsappSentAt: nowIso() },
    }));
  } catch (error) {
    console.warn("[fiscalize-approval] Request WhatsApp notification failed", error);
    // WhatsApp is best-effort; the in-app notification already carries the alert.
  }
}

/** Best-effort WhatsApp alert for the decision. Never lets a notification failure affect the result. */
async function notifyFiscalizeReviewDecided(args: {
  tenantId: string;
  approvalId: string;
  requesterId: string;
  deciderName: string;
  decision: "approve" | "reject";
  invoiceNumber: string;
  decisionNote: string;
}) {
  try {
    const profile = await getUserProfile(args.requesterId);
    const result = await sendFiscalizeReviewDecidedWhatsApp({
      phone: profile.phone,
      deciderName: args.deciderName,
      decision: args.decision,
      invoiceNumber: args.invoiceNumber,
      decisionNote: args.decisionNote,
      approvalId: args.approvalId,
      tenantId: args.tenantId,
    });
    if (result.status !== "sent") return;
    await runUnscoped(() => db.fiscalizeApproval.updateMany({
      where: { id: args.approvalId, tenantId: args.tenantId, decisionWhatsappSentAt: null },
      data: { decisionWhatsappSentAt: nowIso() },
    }));
  } catch (error) {
    console.warn("[fiscalize-approval] Decision WhatsApp notification failed", error);
    // WhatsApp is best-effort; the in-app notification already carries the alert.
  }
}

const MAX_BULK = 50;
const SALE_INVOICE = "sale_invoice";

/** True when the invoice was saved after the given moment (an unparsable or missing date counts as unchanged). */
function invoiceChangedSince(updatedAt: string | null | undefined, since: string | null | undefined): boolean {
  const changed = Date.parse(updatedAt ?? "");
  const decided = Date.parse(since ?? "");
  return Number.isFinite(changed) && Number.isFinite(decided) && changed > decided;
}

export type ApprovalResult = { ok: true; id?: string } | { ok: false; message: string };

async function me() {
  const { user, permissions: cachedPermissions } = await requireSessionPermissions();
  const permissions = cachedPermissions.isSuperadminBypass ? cachedPermissions : await freshInvoicePermissions(user.id);
  const tenantId = await requireTenantId("FiscalizeApproval");
  return { user, permissions, tenantId };
}

/** A company user asks a reviewer to approve fiscalizing a posted sale invoice. */
export async function requestFiscalizeApproval(
  documentId: string,
  assigneeId: string,
  note = "",
): Promise<ApprovalResult> {
  try {
    const { user, permissions, tenantId } = await me();
    guardPermission(documentActionKey(SALE_INVOICE, "post"), permissions);
    const [doc, approvers, open, [latest]] = await Promise.all([
      db.document.findFirst({ where: { id: documentId } }),
      approverUserIds(tenantId),
      db.fiscalizeApproval.findFirst({ where: { documentId, status: { in: ["pending", "approved"] } } }),
      db.fiscalizeApproval.findMany({ where: { documentId }, orderBy: { createdAt: "desc" }, take: 1 }),
    ]);
    if (!doc || doc.type !== SALE_INVOICE) return { ok: false, message: "Invoice not found." };
    if (doc.status !== "posted" || doc.cancelled) {
      return { ok: false, message: "Only posted invoices can be sent for approval." };
    }
    if (doc.fbrStatus === "fiscalized") return { ok: false, message: "This invoice is already fiscalized." };
    if (doc.fbrStatus === "pending") return { ok: false, message: "This invoice is already being sent to FBR." };

    if (!approvers.includes(assigneeId)) {
      return { ok: false, message: "Choose an active reviewer who can approve fiscalization." };
    }
    if (assigneeId === user.id) {
      return { ok: false, message: "Choose a different reviewer to approve this invoice." };
    }
    if (open) return { ok: false, message: "An approval request is already waiting for this invoice." };
    if (latest?.status === "rejected" && !invoiceChangedSince(doc.updatedAt, latest.decidedAt)) {
      return { ok: false, message: "This invoice was not approved. Update the invoice before sending it for review again." };
    }

    const ts = nowIso();
    const cleanNote = note.trim().slice(0, 500);
    let approvalId: string;
    if (latest?.status === "rejected") {
      // Rows rejected before the audit trail recorded requests carry no history yet. Copy the
      // earlier request and decision into the trail first, so the thread keeps every round.
      const existingTrail = await db.auditEvent.findMany({
        where: { entity: FISCALIZE_AUDIT_ENTITY, entityId: latest.id },
      });
      if (!existingTrail.length) {
        await db.auditEvent.create({
          data: {
            entity: FISCALIZE_AUDIT_ENTITY,
            entityId: latest.id,
            action: "requested",
            payload: JSON.stringify({ documentId, note: latest.note, actorId: latest.requestedBy }),
            createdAt: latest.createdAt,
          },
        });
        await db.auditEvent.create({
          data: {
            entity: FISCALIZE_AUDIT_ENTITY,
            entityId: latest.id,
            action: "rejected",
            payload: JSON.stringify({ documentId, decisionNote: latest.decisionNote, actorId: latest.decidedBy }),
            createdAt: latest.decidedAt ?? latest.updatedAt,
          },
        });
      }
      // Resubmitting after a rejection reopens that same card, so the invoice keeps a single approval card.
      const [reopened] = await db.fiscalizeApproval.updateManyReturning({
        where: { id: latest.id, tenantId, status: "rejected" },
        data: {
          status: "pending",
          requestedBy: user.id,
          assignedTo: assigneeId,
          note: cleanNote,
          decisionNote: "",
          decidedBy: null,
          decidedAt: null,
          // Reset the WhatsApp markers so the new request and its decision are delivered again.
          requestWhatsappSentAt: null,
          decisionWhatsappSentAt: null,
          updatedAt: ts,
        },
      });
      if (!reopened) return { ok: false, message: "This request was already sent again. Refresh the page." };
      approvalId = reopened.id;
      // The card now shows the new request, so keep the earlier rejection in the audit trail.
      await audit("fiscalize_approval", approvalId, "resubmitted", { documentId, note: cleanNote, actorId: user.id })
        .catch((error: unknown) => console.error("[fiscalize-approval] Could not audit resubmission", error));
    } else {
      approvalId = crypto.randomUUID();
      await db.fiscalizeApproval.create({
        data: {
          id: approvalId,
          tenantId,
          documentId,
          requestedBy: user.id,
          assignedTo: assigneeId,
          status: "pending",
          note: cleanNote,
          decisionNote: "",
          decidedBy: null,
          decidedAt: null,
          createdAt: ts,
          updatedAt: ts,
        },
      });
      await audit("fiscalize_approval", approvalId, "requested", { documentId, note: cleanNote, actorId: user.id })
        .catch((error: unknown) => console.error("[fiscalize-approval] Could not audit request", error));
    }
    await notify({
      tenantId,
      userIds: [assigneeId],
      kind: "fiscalize_request",
      title: `Approval needed: invoice ${doc.number}`,
      body: `${user.name ?? "A team member"} asked you to approve sending ${doc.number} to FBR.`,
      href: `/approvals/fiscalize/${approvalId}`,
    });
    after(() => notifyFiscalizeReviewRequested({
      tenantId,
      approvalId,
      assigneeId,
      requesterName: user.name ?? "A team member",
      invoiceNumber: doc.number,
    }));
    // Render and store the invoice PDF now, so the reviewer's first preview replays it.
    after(() => warmErpDocumentPdf({ tenantId, documentType: SALE_INVOICE, documentId }));
    revalidatePath("/");
    revalidatePath("/approvals/fiscalize");
    return { ok: true, id: approvalId };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "Could not send the request." };
  }
}

/** The assigned reviewer approves or rejects. */
export async function decideFiscalizeApproval(
  approvalId: string,
  decision: "approve" | "reject",
  decisionNote = "",
): Promise<ApprovalResult> {
  try {
    const { user, tenantId } = await me();
    const [approvers, row] = await Promise.all([
      approverUserIds(tenantId),
      db.fiscalizeApproval.findFirst({ where: { id: approvalId, tenantId } }),
    ]);
    if (!approvers.includes(user.id)) {
      return { ok: false, message: "Only a reviewer with approval rights can decide this." };
    }
    if (!row || row.status !== "pending") return { ok: false, message: "This request is no longer open." };
    if (row.assignedTo !== user.id) {
      return { ok: false, message: "This request is assigned to another reviewer." };
    }
    if (row.requestedBy === user.id) {
      return { ok: false, message: "You cannot decide your own request." };
    }
    const ts = nowIso();
    const note = decisionNote.trim().slice(0, 500);
    // Conditional update: another reviewer (or a double click) cannot decide the same request twice.
    const [decided, doc] = await Promise.all([db.fiscalizeApproval.updateManyReturning({
      where: { id: row.id, status: "pending", assignedTo: user.id },
      data: {
        status: decision === "approve" ? "approved" : "rejected",
        decisionNote: note,
        decidedBy: user.id,
        decidedAt: ts,
        updatedAt: ts,
      },
    }), db.document.findFirst({ where: { id: row.documentId } }).catch((error: unknown) => {
      console.warn("[fiscalize-approval] Could not load invoice for decision notification", error);
      return null;
    })]);
    if (!decided.length) return { ok: false, message: "This request is no longer open." };
    const number = doc?.number ?? "";
    await Promise.all([audit("fiscalize_approval", row.id, decision === "approve" ? "approved" : "rejected", {
      documentId: row.documentId,
      decisionNote: note,
      actorId: user.id,
    }).catch((error: unknown) => console.error("[fiscalize-approval] Could not audit saved decision", error)), notify({
      tenantId,
      userIds: [row.requestedBy],
      kind: decision === "approve" ? "fiscalize_approved" : "fiscalize_rejected",
      title: decision === "approve" ? `Approved: invoice ${number}` : `Not approved: invoice ${number}`,
      body:
        decision === "approve"
          ? `${user.name ?? "A reviewer"} approved. You can now send this invoice to FBR.`
          : `${user.name ?? "A reviewer"} did not approve${note ? `: ${note}` : "."}`,
      href: doc ? `/docs/sale_invoice/${doc.number}` : "/docs/sale_invoice",
    })]);
    after(() => notifyFiscalizeReviewDecided({
      tenantId,
      approvalId: row.id,
      requesterId: row.requestedBy,
      deciderName: user.name ?? "A reviewer",
      decision,
      invoiceNumber: number,
      decisionNote: note,
    }));
    revalidatePath("/approvals/fiscalize");
    return { ok: true, id: row.id };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "Could not record the decision." };
  }
}

/**
 * The requester takes back a request that is still pending, or drops an approval they never sent.
 * Frees the invoice so a new request can be made. The assigned admin is told in-app.
 */
export async function withdrawFiscalizeApproval(approvalId: string): Promise<ApprovalResult> {
  try {
    const { user, tenantId } = await me();
    const row = await db.fiscalizeApproval.findFirst({ where: { id: approvalId, tenantId } });
    if (!row || row.requestedBy !== user.id) {
      return { ok: false, message: "Only the person who asked can withdraw this request." };
    }
    const ts = nowIso();
    const [closed, doc] = await Promise.all([db.fiscalizeApproval.updateManyReturning({
      where: { id: row.id, requestedBy: user.id, status: { in: ["pending", "approved"] } },
      data: { status: "cancelled", decisionNote: "Withdrawn by the requester.", updatedAt: ts },
    }), db.document.findFirst({ where: { id: row.documentId } }).catch((error: unknown) => {
      console.warn("[fiscalize-approval] Could not load invoice for withdrawal notification", error);
      return null;
    })]);
    if (!closed.length) return { ok: false, message: "This request is already closed." };
    const number = doc?.number ?? "";
    await Promise.all([audit("fiscalize_approval", row.id, "withdrawn", { documentId: row.documentId, actorId: user.id }).catch((error: unknown) => console.error("[fiscalize-approval] Could not audit saved withdrawal", error)), notify({
      tenantId,
      userIds: [row.assignedTo],
      kind: "fiscalize_cancelled",
      title: `Request withdrawn: invoice ${number}`.trim(),
      body: `${user.name ?? "The requester"} withdrew the request.`,
      href: `/approvals/fiscalize/${row.id}`,
    })]);
    revalidatePath("/approvals/fiscalize");
    revalidatePath(`/docs/sale_invoice/${number}`);
    return { ok: true, id: row.id };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "Could not withdraw the request." };
  }
}

export type InvoiceApprover = { id: string; name: string; avatarStyle: AvatarStyleId; avatar: AvatarChoice | null };

/** Active company reviewers who can approve fiscalization, for the request picker and the reviewer avatar. */
export async function listInvoiceApprovers(): Promise<InvoiceApprover[]> {
  const { tenantId, user } = await me();
  const [approverIds, admins] = await Promise.all([
    approverUserIds(tenantId),
    db.appUser.findMany({ where: { tenantId, role: { in: ["admin", "staff"] }, active: true } }),
  ]);
  const ids = new Set(approverIds);
  const approvers = admins.filter((admin) => ids.has(admin.id) && admin.id !== user.id);
  const userIds = approvers.map((admin) => admin.id);
  const [styles, choices] = await Promise.all([getAvatarStylesForUsers(userIds), getAvatarChoicesForUsers(userIds)]);
  return approvers.map((admin) => ({
    id: admin.id,
    name: admin.name,
    avatarStyle: styles.get(admin.id) ?? DEFAULT_AVATAR_STYLE,
    avatar: choices.get(admin.id) ?? null,
  }));
}

export type ApprovalRow = Pick<
  FiscalizeApproval,
  "id" | "documentId" | "requestedBy" | "assignedTo" | "status" | "note" | "decisionNote" | "createdAt" | "decidedBy" | "decidedAt"
> & {
  documentNumber: string;
  documentAmount: number;
  partyName: string;
  requesterName: string;
  requesterAvatarStyle: AvatarStyleId;
  assigneeName: string;
  assigneeAvatarStyle: AvatarStyleId;
  deciderName: string | null;
  deciderAvatarStyle: AvatarStyleId | null;
  /** The request's messages, oldest first, grouped into rounds by the card. */
  thread: ApprovalThreadEvent[];
};

/** Latest request visible to this user for one invoice, without loading their whole history. */
export type InvoiceFiscalizeApproval = Pick<FiscalizeApproval, "id" | "status" | "requestedBy" | "assignedTo" | "note" | "decisionNote" | "createdAt" | "decidedAt"> & {
  requesterName: string;
  /** True once the invoice was saved after a rejection, so the requester may ask for review again. */
  invoiceUpdatedSinceDecision: boolean;
};

export async function getInvoiceFiscalizeApproval(documentId: string): Promise<InvoiceFiscalizeApproval | null> {
  const { user, tenantId } = await me();
  const select = "id,status,requestedBy,assignedTo,note,decisionNote,createdAt,decidedAt";
  const [raised, incoming] = await Promise.all([
    db.fiscalizeApproval.findMany({ where: { tenantId, documentId, requestedBy: user.id }, orderBy: { createdAt: "desc" }, take: 1, select }),
    db.fiscalizeApproval.findMany({ where: { tenantId, documentId, assignedTo: user.id, status: { in: ["pending", "approved"] } }, orderBy: { createdAt: "desc" }, take: 1, select }),
  ]);
  const row = [...raised, ...incoming].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  if (!row) return null;
  const [requester, doc] = await Promise.all([
    db.appUser.findFirst({ where: { id: row.requestedBy } }),
    row.status === "rejected" ? db.document.findFirst({ where: { id: documentId } }) : null,
  ]);
  return {
    ...row,
    requesterName: requester?.name ?? "A team member",
    invoiceUpdatedSinceDecision: row.status === "rejected" && invoiceChangedSince(doc?.updatedAt, row.decidedAt),
  };
}

/**
 * Marks this user's unread approve/reject decision notices as read once they open Approvals,
 * which clears the requester's badge. Returns how many were marked.
 */
export async function markFiscalizeDecisionsSeen(): Promise<number> {
  const { user, tenantId } = await me();
  const readAt = nowIso();
  const marked = await db.notification.updateManyReturning({
    where: {
      tenantId,
      userId: user.id,
      readAt: null,
      kind: { in: [...FISCALIZE_DECISION_NOTIFICATION_KINDS] },
    },
    data: { readAt },
  });
  invalidateUnreadCount([user.id]);
  invalidatePendingApprovalCounts();
  return marked.length;
}

/** Approval requests this user raised, plus pending ones assigned to them as a reviewer. */
export async function listFiscalizeApprovals(): Promise<ApprovalRow[]> {
  const { user } = await me();
  const [raised, incoming] = await Promise.all([db.fiscalizeApproval.findMany({
    where: { requestedBy: user.id },
    orderBy: { createdAt: "desc" },
    take: 100,
  }), db.fiscalizeApproval.findMany({
    where: { assignedTo: user.id, status: { in: ["pending", "approved"] } },
    orderBy: { createdAt: "desc" },
    take: 100,
  })]);
  const merged = new Map<string, FiscalizeApproval>();
  for (const row of [...incoming, ...raised]) merged.set(row.id, row);
  const list = [...merged.values()];
  const threads = await loadFiscalizeThreads(list);

  const docIds = [...new Set(list.map((row) => row.documentId))];
  const userIds = [
    ...new Set(list.flatMap((row) => [row.requestedBy, row.assignedTo, row.decidedBy].filter((id): id is string => Boolean(id)))),
  ];
  const [docs, users, avatarStyleById] = await Promise.all([
    docIds.length ? db.document.findMany({ where: { id: { in: docIds } }, select: "id,number,grandTotal,partyId" }) : [],
    userIds.length ? db.appUser.findMany({ where: { id: { in: userIds } }, select: "id,name" }) : [],
    getAvatarStylesForUsers(userIds),
  ]);
  const docById = new Map(docs.map((doc) => [doc.id, doc]));

  const partyIds = [...new Set(docs.map((doc) => doc.partyId).filter((id): id is string => Boolean(id)))];
  const parties = partyIds.length ? await db.party.findMany({ where: { id: { in: partyIds } }, select: "id,name" }) : [];
  const partyNameById = new Map(parties.map((party) => [party.id, party.name]));

  const nameById = new Map(users.map((u) => [u.id, u.name]));

  return list.map((row) => {
    const doc = docById.get(row.documentId);
    return {
      id: row.id,
      documentId: row.documentId,
      requestedBy: row.requestedBy,
      assignedTo: row.assignedTo,
      decidedBy: row.decidedBy,
      status: row.status,
      note: row.note,
      decisionNote: row.decisionNote,
      createdAt: row.createdAt,
      decidedAt: row.decidedAt,
      documentNumber: doc?.number ?? "",
      documentAmount: doc?.grandTotal ?? 0,
      partyName: (doc?.partyId && partyNameById.get(doc.partyId)) || "",
      requesterName: nameById.get(row.requestedBy) ?? "A team member",
      requesterAvatarStyle: avatarStyleById.get(row.requestedBy) ?? DEFAULT_AVATAR_STYLE,
      assigneeName: nameById.get(row.assignedTo) ?? "a reviewer",
      assigneeAvatarStyle: avatarStyleById.get(row.assignedTo) ?? DEFAULT_AVATAR_STYLE,
      deciderName: row.decidedBy ? nameById.get(row.decidedBy) ?? "a reviewer" : null,
      deciderAvatarStyle: row.decidedBy ? avatarStyleById.get(row.decidedBy) ?? DEFAULT_AVATAR_STYLE : null,
      thread: threads.get(row.id) ?? [],
    };
  });
}

export type FiscalizeApprovalStats = {
  waitingOnYou: number;
  yourRequestsOpen: number;
  approved30: number;
  rejected30: number;
};

/** KPI counts for the approvals list header. Approved/rejected cover decisions made in the last 30 days. */
export async function getFiscalizeApprovalStats(): Promise<FiscalizeApprovalStats> {
  const { user } = await me();
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const [waiting, raised, approved, rejected] = await Promise.all([
    db.fiscalizeApproval.count({ where: { assignedTo: user.id, status: "pending" } }),
    db.fiscalizeApproval.count({ where: { requestedBy: user.id, status: "pending" } }),
    db.fiscalizeApproval.count({ where: { assignedTo: user.id, status: "approved", decidedAt: { gte: since } } }),
    db.fiscalizeApproval.count({ where: { assignedTo: user.id, status: "rejected", decidedAt: { gte: since } } }),
  ]);
  return {
    waitingOnYou: waiting,
    yourRequestsOpen: raised,
    approved30: approved,
    rejected30: rejected,
  };
}

export type BulkFiscalizeResult = {
  ok: boolean;
  message: string;
  results: { id: string; number: string; ok: boolean; message?: string }[];
};

/** Reviewers send several posted sale invoices to FBR in one go. Max 50 per run. */
export async function bulkFiscalizeSaleInvoices(ids: string[]): Promise<BulkFiscalizeResult> {
  const { user, permissions, tenantId } = await me();
  try {
    guardPermission(FISCALIZE_KEY, permissions);
  } catch {
    return { ok: false, message: "You do not have permission to fiscalize invoices.", results: [] };
  }
  if (!canApproveSaleInvoices(permissions)) {
    return { ok: false, message: "Your invoices need reviewer approval. Send each approved invoice from its own page.", results: [] };
  }
  const unique = [...new Set(ids.map((id) => id.trim()).filter(Boolean))].slice(0, MAX_BULK);
  if (!unique.length) return { ok: false, message: "Select at least one invoice.", results: [] };

  const results: BulkFiscalizeResult["results"] = [];
  const requesters = new Map<string, string[]>();
  for (const id of unique) {
    const doc = await db.document.findFirst({ where: { id } });
    if (!doc || doc.type !== SALE_INVOICE) {
      results.push({ id, number: "", ok: false, message: "Not a sale invoice." });
      continue;
    }
    if (isRentalBillTemplateId(doc.invoiceTemplateId)) {
      results.push({ id, number: doc.number, ok: false, message: "Monthly rental bills are kept in the ERP only and are not sent to FBR." });
      continue;
    }
    if (doc.status !== "posted" || doc.cancelled || doc.fbrStatus === "fiscalized") {
      results.push({ id, number: doc.number, ok: false, message: "Only posted, unfiscalized invoices can be sent." });
      continue;
    }
    const approval = await db.fiscalizeApproval.findFirst({ where: { documentId: id, status: "approved" } });
    try {
      const approvalId = await gateFiscalize({ userId: user.id, permissions, documentId: id });
      const outcome = await fiscalizeInvoice(id, "online");
      if (outcome.status === "failed") {
        results.push({ id, number: doc.number, ok: false, message: outcome.message || "FBR rejected the invoice." });
        continue;
      }
      if (outcome.status === "fiscalized") await markApprovalUsed(approvalId, user.id);
      if (approval) {
        requesters.set(approval.requestedBy, [...(requesters.get(approval.requestedBy) ?? []), doc.number]);
      }
      results.push({ id, number: doc.number, ok: true });
    } catch (error) {
      results.push({ id, number: doc.number, ok: false, message: error instanceof Error ? error.message : "FBR error." });
    }
  }

  const sent = results.filter((r) => r.ok).length;
  const failed = results.length - sent;
  await notify({
    tenantId,
    userIds: [user.id],
    kind: "bulk_fiscalize",
    title: `Fiscalized ${sent} of ${results.length} invoice(s)`,
    body: failed ? `${failed} failed. Open the list to see why.` : "All selected invoices were accepted by FBR.",
    href: "/docs/sale_invoice",
  });
  for (const [requesterId, numbers] of requesters) {
    await notify({
      tenantId,
      userIds: [requesterId],
      kind: "fiscalize_done",
      title: `Sent to FBR: ${numbers.join(", ")}`,
      body: "A reviewer fiscalized your approved invoice(s).",
      href: "/docs/sale_invoice",
    });
  }
  revalidatePath("/docs/sale_invoice");
  return {
    ok: failed === 0,
    message: `${sent} sent to FBR${failed ? `, ${failed} failed` : ""}.`,
    results,
  };
}
