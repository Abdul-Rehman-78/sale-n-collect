/**
 * "Sorry for the inconvenience" utility templates for mistakes sent to a client
 * (wrong invoice, amount, duplicate, recipient, payment details, reminder, attachment, message).
 *
 * Two families exist, one per WhatsApp Business Account:
 * - platform number: `erp_apology_<scenario>`, slots {{1}} customer, {{2}} company, {{3}} invoice no.
 * - MAB own account: `mab_brand_apology_<scenario>`, slots {{1}} customer, {{2}} invoice no.
 *
 * Pure helpers only: no network, no i18n, so the client dialog and the server can share them.
 */

export const APOLOGY_SCENARIOS = [
  "wrong_invoice",
  "wrong_amount",
  "duplicate_invoice",
  "wrong_recipient",
  "wrong_payment_details",
  "wrong_reminder",
  "wrong_attachment",
  "wrong_message",
] as const;

export type ApologyScenario = (typeof APOLOGY_SCENARIOS)[number];

export type ApologyFamily = "platform" | "mab";

const FAMILY_PREFIX: Record<ApologyFamily, string> = {
  platform: "erp_apology_",
  mab: "mab_brand_apology_",
};

/** Semantic variable behind each positional slot, per family. Slot numbers match the approved bodies. */
const FAMILY_SLOTS: Record<ApologyFamily, Record<string, ApologySlotVariable>> = {
  platform: { "1": "customer_name", "2": "company_name", "3": "invoice_no" },
  mab: { "1": "customer_name", "2": "invoice_no" },
};

export type ApologySlotVariable = "customer_name" | "company_name" | "invoice_no";

/** Every apology template name the inbox may show or send, across both families. */
export const APOLOGY_TEMPLATE_NAMES: readonly string[] = APOLOGY_SCENARIOS.flatMap((scenario) =>
  (Object.keys(FAMILY_PREFIX) as ApologyFamily[]).map((family) => `${FAMILY_PREFIX[family]}${scenario}`),
);

export function apologyFamilyOf(templateName: string): ApologyFamily | null {
  for (const family of Object.keys(FAMILY_PREFIX) as ApologyFamily[]) {
    if (templateName.startsWith(FAMILY_PREFIX[family])) return family;
  }
  return null;
}

/** Scenario for an apology template name, or null when the name is not an apology template. */
export function apologyScenarioOf(templateName: string): ApologyScenario | null {
  const family = apologyFamilyOf(templateName);
  if (!family) return null;
  const scenario = templateName.slice(FAMILY_PREFIX[family].length);
  return (APOLOGY_SCENARIOS as readonly string[]).includes(scenario) ? (scenario as ApologyScenario) : null;
}

export function isApologyTemplateName(templateName: string): boolean {
  return apologyScenarioOf(templateName) !== null;
}

/**
 * The field a positional slot stands for, e.g. `{{3}}` on an erp_apology template is `invoice_no`.
 * Returns the slot itself for non-apology templates, so callers can use it unconditionally.
 */
export function apologySlotVariable(templateName: string, slot: string): string {
  const family = apologyFamilyOf(templateName);
  if (!family || !isApologyTemplateName(templateName)) return slot;
  return FAMILY_SLOTS[family][slot] ?? slot;
}

/**
 * Maps the inbox's variable defaults (`customer_name`, `company_name`, `invoice_no`) onto the
 * positional slots of one apology template. Other templates are returned unchanged.
 */
export function apologySlotDefaults(templateName: string, defaults: Record<string, string>): Record<string, string> {
  const family = apologyFamilyOf(templateName);
  if (!family || !isApologyTemplateName(templateName)) return defaults;
  const out: Record<string, string> = { ...defaults };
  for (const [slot, variable] of Object.entries(FAMILY_SLOTS[family])) {
    const value = defaults[variable]?.trim();
    if (value) out[slot] = value;
  }
  return out;
}
