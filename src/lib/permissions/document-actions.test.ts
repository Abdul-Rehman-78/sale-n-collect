import { describe, expect, it } from "vitest";
import { buildDocumentCaps } from "@/lib/permissions/document-caps";
import { documentActionKey } from "@/lib/permissions/document-actions";
import type { ResolvedPermissions } from "@/lib/permissions/types";

describe("documentActionKey", () => {
  it("maps sale invoice post to sales.sale_invoice.post", () => {
    expect(documentActionKey("sale_invoice", "post")).toBe("sales.sale_invoice.post");
  });
});

describe("buildDocumentCaps", () => {
  const allGranted: ResolvedPermissions = {
    keys: new Set([documentActionKey("purchase_invoice", "post")]),
    isSuperadminBypass: false,
  };

  it("does not throw for purchase invoices without FBR fiscalize", () => {
    const caps = buildDocumentCaps("purchase_invoice", allGranted);
    expect(caps.fiscalize).toBe(false);
    expect(caps.offline).toBe(false);
    expect(caps.post).toBe(true);
  });
});
