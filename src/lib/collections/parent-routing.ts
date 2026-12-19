import { billingPhone } from "@/lib/collections/whatsapp-billing/phone";
import { PARTY_DOCUMENT_PARAM_LIMITS } from "@/lib/whatsapp/templates";

export const COLLECTION_PARENT_TYPES = ["company", "organization", "family"] as const;
export type CollectionParentType = (typeof COLLECTION_PARENT_TYPES)[number];

export const COLLECTION_PARENT_TYPE_LABEL: Record<CollectionParentType, string> = {
  company: "Company",
  organization: "Organization",
  family: "Family",
};

export const TAX_RETURN_MAX_BYTES = 6 * 1024 * 1024;
export const TAX_RETURN_CYCLE_SUFFIX = ":tax_return";

const INVOICE_LABEL_PREFIX = "Invoice for ";
const TAX_RETURN_LABEL_PREFIX = "Tax return for ";

export type DestinationParent = {
  id: string;
  name: string;
  whatsappPhone: string;
  centralizedDelivery: boolean;
};

export type CollectionDestinationMode = "unattended" | "parent" | "member";

export type ResolvedCollectionDestination = {
  phone: string;
  partyName: string;
  /** Null keeps the invoice document label already used for this receivable. */
  invoiceLabel: string | null;
  parentId: string;
  parentName: string;
};

export type ParentChoiceRow = {
  parentId?: string | null;
  parentName?: string | null;
  parentPhoneOk?: boolean;
};

export function validateCollectionParent(input: {
  name: string;
  entityType: string;
  whatsappPhone: string;
  centralizedDelivery: boolean;
}):
  | { ok: true; value: { name: string; entityType: CollectionParentType; whatsappPhone: string; centralizedDelivery: boolean } }
  | { ok: false; message: string } {
  const name = input.name.replace(/\s+/g, " ").trim();
  if (!name) return { ok: false, message: "Parent name is required." };
  if (name.length > 120) return { ok: false, message: "Parent name must be 120 characters or fewer." };
  const entityType = collectionParentType(input.entityType);
  const phoneRaw = input.whatsappPhone.trim();
  let whatsappPhone = "";
  if (phoneRaw) {
    const parsed = billingPhone(phoneRaw);
    if (!parsed.ok) {
      return { ok: false, message: "Enter a valid mobile number." };
    }
    whatsappPhone = parsed.e164;
  }
  if (input.centralizedDelivery && !whatsappPhone) {
    return { ok: false, message: "Enter the official WhatsApp number before turning on centralized delivery." };
  }
  return { ok: true, value: { name, entityType, whatsappPhone, centralizedDelivery: input.centralizedDelivery === true } };
}

export type ParentMembershipRow = {
  id: string;
  parentId: string | null;
  deletedAt?: string | null;
};

/** Which live receivables should gain or lose this parent. Amounts stay untouched. */
export function parentMembershipPlan(input: {
  parentId: string;
  selectedIds: string[];
  receivables: ParentMembershipRow[];
}): { ok: true; linkIds: string[]; unlinkIds: string[] } | { ok: false; message: string } {
  const live = input.receivables.filter((row) => !row.deletedAt);
  const liveIds = new Set(live.map((row) => row.id));
  const selected = [...new Set(input.selectedIds.map((id) => id.trim()).filter(Boolean))];
  if (selected.some((id) => !liveIds.has(id))) {
    return { ok: false, message: "A receivable was not found." };
  }
  const selectedSet = new Set(selected);
  return {
    ok: true,
    linkIds: selected.filter((id) => live.find((row) => row.id === id)?.parentId !== input.parentId),
    unlinkIds: live.filter((row) => row.parentId === input.parentId && !selectedSet.has(row.id)).map((row) => row.id),
  };
}

export function collectionParentType(value: string | null | undefined): CollectionParentType {
  return COLLECTION_PARENT_TYPES.includes(value as CollectionParentType) ? (value as CollectionParentType) : "company";
}

export function memberDocumentLabel(prefix: string, memberName: string): string {
  const limit = PARTY_DOCUMENT_PARAM_LIMITS.label;
  const name = memberName.replace(/\s+/g, " ").trim() || "Member";
  const room = Math.max(0, limit - prefix.length);
  return `${prefix}${name.slice(0, room)}`;
}

export function invoiceLabelForMember(memberName: string): string {
  return memberDocumentLabel(INVOICE_LABEL_PREFIX, memberName);
}

export function taxReturnLabelForMember(memberName: string): string {
  return memberDocumentLabel(TAX_RETURN_LABEL_PREFIX, memberName);
}

export function taxReturnCycleKey(cycleKey: string): string {
  return cycleKey.endsWith(TAX_RETURN_CYCLE_SUFFIX) ? cycleKey : `${cycleKey}${TAX_RETURN_CYCLE_SUFFIX}`;
}

export function taxReturnFileName(memberName: string): string {
  const base = memberName
    .replace(/[^\w.-]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 40);
  return `${base || "member"}-tax-return.pdf`;
}

function parentPhoneError(phone: string): string | null {
  const parsed = billingPhone(phone);
  if (parsed.ok) return null;
  return parsed.reason === "missing"
    ? "Parent WhatsApp number is missing."
    : "Parent WhatsApp number is not a valid mobile.";
}

function memberDestination(memberName: string, memberPhone: string):
  | { ok: true; destination: ResolvedCollectionDestination }
  | { ok: false; error: string } {
  const parsed = billingPhone(memberPhone);
  if (!parsed.ok) {
    return {
      ok: false,
      error: parsed.reason === "missing" ? "Phone number is missing." : "Phone number is not a valid mobile.",
    };
  }
  return {
    ok: true,
    destination: {
      phone: parsed.e164,
      partyName: memberName,
      invoiceLabel: null,
      parentId: "",
      parentName: "",
    },
  };
}

function parentDestination(parent: DestinationParent, memberName: string):
  | { ok: true; destination: ResolvedCollectionDestination }
  | { ok: false; error: string } {
  const invalid = parentPhoneError(parent.whatsappPhone);
  if (invalid) return { ok: false, error: invalid };
  const parsed = billingPhone(parent.whatsappPhone);
  if (!parsed.ok) return { ok: false, error: "Parent WhatsApp number is not a valid mobile." };
  return {
    ok: true,
    destination: {
      phone: parsed.e164,
      partyName: parent.name.trim() || "Parent",
      invoiceLabel: invoiceLabelForMember(memberName),
      parentId: parent.id,
      parentName: parent.name.trim(),
    },
  };
}

/** Where one receivable's WhatsApp messages go. A bad parent number never falls back to the member. */
export function resolveCollectionDestination(args: {
  mode: CollectionDestinationMode;
  memberName: string;
  memberPhone: string;
  parent: DestinationParent | null;
  expectedParentId?: string | null;
}): { ok: true; destination: ResolvedCollectionDestination } | { ok: false; error: string } {
  if (args.mode === "member") return memberDestination(args.memberName, args.memberPhone);

  if (args.mode === "parent") {
    if (!args.parent || (args.expectedParentId && args.parent.id !== args.expectedParentId)) {
      return { ok: false, error: "This invoice is not linked to the selected parent." };
    }
    return parentDestination(args.parent, args.memberName);
  }

  if (args.parent?.centralizedDelivery) return parentDestination(args.parent, args.memberName);
  return memberDestination(args.memberName, args.memberPhone);
}

/** Manual Parent number is available only for one parent with a valid official number. */
export function parentSendChoice(rows: readonly ParentChoiceRow[]):
  | { ok: true; parentId: string; parentName: string }
  | { ok: false; reason: string } {
  if (!rows.length) return { ok: false, reason: "Select at least one invoice." };
  const parentIds = [...new Set(rows.map((row) => row.parentId).filter((id): id is string => Boolean(id)))];
  const unlinked = rows.some((row) => !row.parentId);
  if (parentIds.length > 1) {
    return { ok: false, reason: "Parent number is unavailable because these invoices belong to different parents." };
  }
  if (unlinked || parentIds.length !== 1) {
    return { ok: false, reason: "Parent number is unavailable because an invoice is not linked to a parent." };
  }
  if (rows.some((row) => !row.parentPhoneOk)) {
    return { ok: false, reason: "Parent number is unavailable because the official WhatsApp number is missing or invalid." };
  }
  return { ok: true, parentId: parentIds[0], parentName: rows.find((row) => row.parentName)?.parentName?.trim() || "Parent" };
}
