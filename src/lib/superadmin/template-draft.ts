import type { TemplateId } from "./template-catalog-list";

export type TemplateDraftDefinition = Partial<Record<"subject" | "headline" | "bodyText" | "heading" | "accentColor", string>>;

/** Fields consumed by the production builders; fixed shells and Meta copy stay read-only. */
export function templateDraftFields(id: TemplateId, company = false): (keyof TemplateDraftDefinition)[] {
  if (id.startsWith("doc_email_") || id.startsWith("col_email_")) return ["subject", "bodyText"];
  if (id === "col_wa_invoice_dispatch") return ["bodyText"];
  if (id.startsWith("email_") && !id.startsWith("email_document_")) return company ? [] : ["subject", "headline"];
  if (id.startsWith("inv_") && id !== "inv_col_flyer_mab") return company && id.startsWith("inv_col_") ? ["heading", "accentColor"] : ["heading"];
  return [];
}

export function validateTemplateDraft(id: TemplateId, draft: TemplateDraftDefinition, company = false): TemplateDraftDefinition {
  const allowed = templateDraftFields(id, company);
  const result: TemplateDraftDefinition = {};
  for (const [key, value] of Object.entries(draft)) {
    if (!allowed.includes(key as keyof TemplateDraftDefinition)) throw new Error("This field cannot be customized.");
    const limit = key === "bodyText" ? 20000 : key === "heading" ? 80 : key === "accentColor" ? 16 : 200;
    if (typeof value !== "string" || value.length > limit) throw new Error("Template field exceeds its allowed length.");
    if (key === "accentColor" && value && !/^#[0-9a-f]{6}$/i.test(value)) throw new Error("Enter a six-digit hex color.");
    result[key as keyof TemplateDraftDefinition] = value;
  }
  return result;
}
