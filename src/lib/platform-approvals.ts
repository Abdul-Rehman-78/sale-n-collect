import "server-only";

import { getPlatformSetting } from "@/lib/app-settings";
import { mutatePlatformSetting } from "@/lib/platform-setting-store";
import { nowIso } from "@/lib/format";
import type { ApprovalRequest, ApprovalType } from "@/lib/approval-types";

export {
  approvalMeta,
  COMPANY_APPROVAL_TYPES,
  validateCompanyApprovalRequest,
} from "@/lib/approval-types";
export type { ApprovalRequest, ApprovalType, CompanyApprovalType } from "@/lib/approval-types";

export const APPROVAL_QUEUE_KEY = "platform_approval_queue";

export async function listApprovalRequests(): Promise<ApprovalRequest[]> {
  const raw = await getPlatformSetting(APPROVAL_QUEUE_KEY);
  if (!raw) return [];
  try {
    const rows = JSON.parse(raw) as ApprovalRequest[];
    return Array.isArray(rows) ? rows : [];
  } catch {
    return [];
  }
}

function mutateApprovalRequests<T>(mutation: (rows: ApprovalRequest[]) => T): Promise<T> {
  return mutatePlatformSetting(APPROVAL_QUEUE_KEY, (raw) => {
    const rows: ApprovalRequest[] = JSON.parse(raw);
    if (!Array.isArray(rows)) throw new Error("Approval history could not be read.");
    const result = mutation(rows);
    return { value: JSON.stringify(rows), result };
  });
}

export async function submitApprovalRequest(input: {
  type: ApprovalType;
  companyId: string;
  companyName: string;
  initiatedBy: string;
  initiatedByEmail: string;
  note?: string;
}) {
  return mutateApprovalRequests((rows) => {
    const duplicate = rows.find(
    (r) => r.type === input.type && r.companyId === input.companyId && r.status === "pending"
  );
  if (duplicate) return duplicate;

  const request: ApprovalRequest = {
    id: `apr_${crypto.randomUUID()}`,
    type: input.type,
    companyId: input.companyId,
    companyName: input.companyName,
    initiatedBy: input.initiatedBy,
    initiatedByEmail: input.initiatedByEmail,
    initiatedAt: nowIso(),
    status: "pending",
    note: input.note?.trim(),
  };
  rows.unshift(request);
  return request;
  });
}

export async function resolveApprovalRequest(
  id: string,
  status: "approved" | "rejected",
  resolvedBy: string,
  reviewNote?: string,
) {
  if (status !== "approved" && status !== "rejected") throw new Error("Choose a valid decision.");
  if (status === "rejected" && !reviewNote?.trim()) throw new Error("Enter a reason for rejection.");
  return mutateApprovalRequests((rows) => {
  const idx = rows.findIndex((r) => r.id === id);
  if (idx < 0) return null;
  if (rows[idx].status !== "pending") throw new Error("This request has already been resolved.");
  rows[idx] = {
    ...rows[idx],
    status,
    resolvedAt: nowIso(),
    resolvedBy,
    reviewNote: reviewNote?.trim() || undefined,
  };
  return rows[idx];
  });
}
