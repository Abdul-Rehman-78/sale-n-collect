export type ApprovalType =
  | "fbr_go_live"
  | "payment_gateway_live"
  | "document_limit"
  | "seat_cap"
  | "coa_change";

export type ApprovalRequest = {
  id: string;
  type: ApprovalType;
  companyId: string;
  companyName: string;
  initiatedBy: string;
  initiatedByEmail: string;
  initiatedAt: string;
  status: "pending" | "approved" | "rejected";
  note?: string;
  resolvedAt?: string;
  resolvedBy?: string;
  reviewNote?: string;
};

const APPROVAL_META: Record<ApprovalType, { title: string; initiatedBy: string; completedBy: string }> = {
  fbr_go_live: {
    title: "FBR production review",
    initiatedBy: "Company admin",
    completedBy: "Platform admin reviews the request",
  },
  payment_gateway_live: {
    title: "Payment gateway live mode",
    initiatedBy: "Company admin",
    completedBy: "Superadmin verifies KYC/docs",
  },
  document_limit: {
    title: "Over document/month limit",
    initiatedBy: "System on post",
    completedBy: "Superadmin raises cap",
  },
  seat_cap: {
    title: "At user seat cap",
    initiatedBy: "Company admin invites user",
    completedBy: "Superadmin raises seat override",
  },
  coa_change: {
    title: "Chart-of-accounts change",
    initiatedBy: "Company admin",
    completedBy: "Superadmin approves",
  },
};

export function approvalMeta(type: ApprovalType) {
  return APPROVAL_META[type];
}

export const COMPANY_APPROVAL_TYPES = ["fbr_go_live"] as const;
export type CompanyApprovalType = typeof COMPANY_APPROVAL_TYPES[number];

export function validateCompanyApprovalRequest(type: string): { ok: true } | { ok: false; message: string } {
  if (!COMPANY_APPROVAL_TYPES.some((supported) => supported === type)) return { ok: false, message: "Choose a supported request type." };
  return { ok: true };
}

