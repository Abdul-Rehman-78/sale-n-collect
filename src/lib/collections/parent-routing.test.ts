import { describe, expect, it } from "vitest";
import {
  invoiceLabelForMember,
  memberDocumentLabel,
  parentMembershipPlan,
  parentSendChoice,
  resolveCollectionDestination,
  taxReturnCycleKey,
  taxReturnLabelForMember,
  validateCollectionParent,
} from "@/lib/collections/parent-routing";

const parent = {
  id: "parent-1",
  name: "North Group",
  whatsappPhone: "+923001112233",
  centralizedDelivery: true,
};

describe("collection parent routing", () => {
  it("keeps an unlinked receivable on its own number", () => {
    const result = resolveCollectionDestination({
      mode: "unattended",
      memberName: "Ayesha",
      memberPhone: "03001112233",
      parent: null,
    });
    expect(result).toMatchObject({ ok: true, destination: { phone: "+923001112233", partyName: "Ayesha", invoiceLabel: null } });
  });

  it("uses the parent number only when centralized delivery is on", () => {
    const routed = resolveCollectionDestination({
      mode: "unattended",
      memberName: "Ayesha",
      memberPhone: "03001112233",
      parent,
    });
    expect(routed).toMatchObject({
      ok: true,
      destination: {
        phone: "+923001112233",
        partyName: "North Group",
        invoiceLabel: "Invoice for Ayesha",
        parentId: "parent-1",
      },
    });
    const own = resolveCollectionDestination({
      mode: "unattended",
      memberName: "Ayesha",
      memberPhone: "03001112233",
      parent: { ...parent, centralizedDelivery: false },
    });
    expect(own).toMatchObject({ ok: true, destination: { partyName: "Ayesha", invoiceLabel: null } });
  });

  it("skips an enabled parent when the official number is invalid", () => {
    const result = resolveCollectionDestination({
      mode: "unattended",
      memberName: "Ayesha",
      memberPhone: "03001112233",
      parent: { ...parent, whatsappPhone: "123" },
    });
    expect(result).toEqual({ ok: false, error: "Parent WhatsApp number is not a valid mobile." });
  });

  it("sends a manual choice to the selected destination", () => {
    expect(resolveCollectionDestination({
      mode: "parent",
      memberName: "Ayesha",
      memberPhone: "03001112233",
      parent: { ...parent, centralizedDelivery: false },
      expectedParentId: "parent-1",
    })).toMatchObject({ ok: true, destination: { partyName: "North Group" } });
    expect(resolveCollectionDestination({
      mode: "member",
      memberName: "Ayesha",
      memberPhone: "03001112233",
      parent,
    })).toMatchObject({ ok: true, destination: { partyName: "Ayesha", parentId: "" } });
  });

  it("disables the parent choice for mixed or incomplete selections", () => {
    expect(parentSendChoice([
      { parentId: "a", parentPhoneOk: true },
      { parentId: "b", parentPhoneOk: true },
    ]).ok).toBe(false);
    expect(parentSendChoice([{ parentId: null, parentPhoneOk: false }])).toMatchObject({
      ok: false,
      reason: "Parent number is unavailable because an invoice is not linked to a parent.",
    });
    expect(parentSendChoice([{ parentId: "a", parentName: "North", parentPhoneOk: false }])).toMatchObject({
      ok: false,
      reason: "Parent number is unavailable because the official WhatsApp number is missing or invalid.",
    });
    expect(parentSendChoice([{ parentId: "a", parentName: "North", parentPhoneOk: true }])).toEqual({
      ok: true,
      parentId: "a",
      parentName: "North",
    });
  });

  it("keeps template labels inside the approved limit and separates the tax-return cycle", () => {
    const longName = "A".repeat(80);
    expect(invoiceLabelForMember(longName).length).toBeLessThanOrEqual(60);
    expect(taxReturnLabelForMember("Ayesha")).toBe("Tax return for Ayesha");
    expect(memberDocumentLabel("Invoice for ", "Ayesha")).toBe("Invoice for Ayesha");
    expect(taxReturnCycleKey("2026-10-29")).toBe("2026-10-29:tax_return");
    expect(taxReturnCycleKey("2026-10-29:tax_return")).toBe("2026-10-29:tax_return");
  });

  it("plans which receivables to link and unlink for a saved parent", () => {
    const receivables = [
      { id: "kept", parentId: "parent-1" },
      { id: "drop", parentId: "parent-1" },
      { id: "open", parentId: null },
      { id: "other", parentId: "parent-2" },
      { id: "gone", parentId: null, deletedAt: "2026-10-01" },
    ];
    expect(parentMembershipPlan({ parentId: "parent-1", selectedIds: ["kept", "open", "other"], receivables })).toEqual({
      ok: true,
      linkIds: ["open", "other"],
      unlinkIds: ["drop"],
    });
    expect(parentMembershipPlan({ parentId: "parent-1", selectedIds: [], receivables })).toEqual({
      ok: true,
      linkIds: [],
      unlinkIds: ["kept", "drop"],
    });
    expect(parentMembershipPlan({ parentId: "parent-1", selectedIds: ["missing"], receivables })).toEqual({
      ok: false,
      message: "A receivable was not found.",
    });
    expect(parentMembershipPlan({ parentId: "parent-1", selectedIds: ["gone"], receivables })).toEqual({
      ok: false,
      message: "A receivable was not found.",
    });
  });

  it("requires a valid number before centralized delivery can be saved", () => {
    expect(validateCollectionParent({ name: "North", entityType: "company", whatsappPhone: "", centralizedDelivery: true }).ok).toBe(false);
    expect(validateCollectionParent({ name: "North", entityType: "company", whatsappPhone: "", centralizedDelivery: false })).toMatchObject({ ok: true });
  });
});
