import { describe, expect, it } from "vitest";
import {
  APOLOGY_SCENARIOS,
  APOLOGY_TEMPLATE_NAMES,
  apologyFamilyOf,
  apologyScenarioOf,
  apologySlotDefaults,
  apologySlotVariable,
  isApologyTemplateName,
} from "@/lib/whatsapp/inbox/apology-templates";
import { isInboxReplyTemplate } from "@/lib/whatsapp/inbox/types";

describe("apology templates", () => {
  it("lists every scenario for both families", () => {
    expect(APOLOGY_SCENARIOS).toHaveLength(8);
    expect(APOLOGY_TEMPLATE_NAMES).toHaveLength(16);
    expect(APOLOGY_TEMPLATE_NAMES).toContain("erp_apology_wrong_invoice");
    expect(APOLOGY_TEMPLATE_NAMES).toContain("mab_brand_apology_wrong_message");
  });

  it("reads the family and scenario from a template name", () => {
    expect(apologyFamilyOf("erp_apology_wrong_amount")).toBe("platform");
    expect(apologyFamilyOf("mab_brand_apology_wrong_amount")).toBe("mab");
    expect(apologyScenarioOf("erp_apology_wrong_reminder")).toBe("wrong_reminder");
    expect(apologyScenarioOf("mab_brand_apology_wrong_attachment")).toBe("wrong_attachment");
  });

  it("does not treat the older mab_apology names or reply templates as brand apologies", () => {
    expect(isApologyTemplateName("mab_apology_wrong_invoice")).toBe(false);
    expect(isApologyTemplateName("erp_apology_unknown")).toBe(false);
    expect(isApologyTemplateName("request_follow_up")).toBe(false);
    expect(apologyScenarioOf("erp_apology_unknown")).toBeNull();
  });

  it("maps positional slots to semantic variables per family", () => {
    expect(apologySlotVariable("erp_apology_wrong_invoice", "1")).toBe("customer_name");
    expect(apologySlotVariable("erp_apology_wrong_invoice", "2")).toBe("company_name");
    expect(apologySlotVariable("erp_apology_wrong_invoice", "3")).toBe("invoice_no");
    expect(apologySlotVariable("mab_brand_apology_wrong_invoice", "2")).toBe("invoice_no");
    // Non-apology templates keep their slot names untouched.
    expect(apologySlotVariable("request_follow_up", "1")).toBe("1");
  });

  it("fills positional slot defaults from the inbox variables", () => {
    const defaults = { customer_name: "Ahmed Traders", company_name: "Acme", invoice_no: "SI-0024" };
    expect(apologySlotDefaults("erp_apology_wrong_invoice", defaults)).toMatchObject({
      "1": "Ahmed Traders",
      "2": "Acme",
      "3": "SI-0024",
    });
    expect(apologySlotDefaults("mab_brand_apology_wrong_invoice", defaults)).toMatchObject({
      "1": "Ahmed Traders",
      "2": "SI-0024",
    });
  });

  it("returns reply template defaults unchanged", () => {
    const defaults = { customer_name: "Ahmed", bank_details: "x" };
    expect(apologySlotDefaults("request_follow_up", defaults)).toEqual(defaults);
  });

  it("accepts apology templates only in English through the inbox filter", () => {
    expect(isInboxReplyTemplate({ name: "erp_apology_wrong_invoice", language: "en" })).toBe(true);
    expect(isInboxReplyTemplate({ name: "mab_brand_apology_wrong_message", language: "en_US" })).toBe(true);
    expect(isInboxReplyTemplate({ name: "erp_apology_wrong_invoice", language: "ur" })).toBe(false);
  });
});
