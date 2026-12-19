import { isValidPhone } from "@/lib/phone";

/**
 * "Attention needed" is computed, not stored. A receivable that came from a sales document needs
 * attention while its email or WhatsApp phone is missing. It leaves the state as soon as those are
 * filled in. The due date is optional and never blocks a receivable. Receivables created by hand keep
 * their existing behaviour.
 */
export const ATTENTION_COLUMN_KEY = "attention";
export const ATTENTION_COLUMN_LABEL = "Attention needed";

export type AttentionField = "email" | "phone" | "dueDate";

export const ATTENTION_FIELD_LABEL: Record<AttentionField, string> = {
  email: "Email",
  phone: "WhatsApp phone",
  dueDate: "Due date",
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isUsableEmail(value: string | null | undefined): boolean {
  return EMAIL_RE.test((value ?? "").trim());
}

export type AttentionRowLike = {
  sourceDocumentId?: string | null;
  status: string;
  contactEmail?: string | null;
  contactPhone?: string | null;
  dueDate?: string | null;
};

/** The missing details for a linked receivable that is still awaiting dispatch. Empty once sent or closed. */
export function attentionFields(row: AttentionRowLike): AttentionField[] {
  if (!row.sourceDocumentId) return [];
  if (row.status !== "pending" && row.status !== "invoiced") return [];
  const missing: AttentionField[] = [];
  if (!isUsableEmail(row.contactEmail)) missing.push("email");
  const phone = (row.contactPhone ?? "").trim();
  if (!phone || !isValidPhone(phone)) missing.push("phone");
  return missing;
}

export function needsAttention(row: AttentionRowLike): boolean {
  return attentionFields(row).length > 0;
}

export function attentionSummary(fields: AttentionField[]): string {
  return fields.map((field) => ATTENTION_FIELD_LABEL[field]).join(", ");
}
