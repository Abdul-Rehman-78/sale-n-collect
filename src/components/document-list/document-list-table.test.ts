import { describe, expect, it } from "vitest";
import { shouldShowDocumentListEmailButton } from "@/components/document-list/document-list-email";

describe("shouldShowDocumentListEmailButton", () => {
  it("shows email control on posted purchase order", () => {
    expect(shouldShowDocumentListEmailButton("purchase_order", "posted")).toBe(true);
  });

  it("does not show email control on draft rows", () => {
    expect(shouldShowDocumentListEmailButton("purchase_order", "draft")).toBe(false);
    expect(shouldShowDocumentListEmailButton("sale_invoice", "draft")).toBe(false);
  });

  it("still shows email control on posted sale invoice", () => {
    expect(shouldShowDocumentListEmailButton("sale_invoice", "posted")).toBe(true);
  });
});
