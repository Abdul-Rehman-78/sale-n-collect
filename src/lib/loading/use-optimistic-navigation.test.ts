import { describe, expect, it } from "vitest";
import { isNewDocumentPath, parseInternalHref, resolveOptimisticPath } from "./use-optimistic-navigation";

describe("parseInternalHref", () => {
  it("extracts pathname and path+search key for internal routes", () => {
    expect(parseInternalHref("/superadmin/analytics")).toEqual({
      pathname: "/superadmin/analytics",
      key: "/superadmin/analytics",
    });
    expect(parseInternalHref("/settings/company?tab=whatsapp#section")).toEqual({
      pathname: "/settings/company",
      key: "/settings/company?tab=whatsapp",
    });
  });

  it("rejects empty, hash-only, external, or protocol-relative hrefs", () => {
    expect(parseInternalHref("")).toBeNull();
    expect(parseInternalHref("#")).toBeNull();
    expect(parseInternalHref("https://example.com")).toBeNull();
    expect(parseInternalHref("//evil.example/path")).toBeNull();
  });
});

describe("resolveOptimisticPath", () => {
  it("returns no pending path when optimistic matches committed pathname", () => {
    expect(resolveOptimisticPath("/superadmin/companies", "/superadmin/companies")).toEqual({
      displayedPath: "/superadmin/companies",
      pendingPath: null,
    });
  });

  it("switches displayedPath and pendingPath immediately while navigating", () => {
    expect(resolveOptimisticPath("/superadmin/companies", "/superadmin/analytics")).toEqual({
      displayedPath: "/superadmin/analytics",
      pendingPath: "/superadmin/analytics",
    });
  });
});

describe("isNewDocumentPath", () => {
  it("matches new-document editor routes only", () => {
    expect(isNewDocumentPath("/docs/sale_invoice/new")).toBe(true);
    expect(isNewDocumentPath("/docs/purchase_order/new")).toBe(true);
    expect(isNewDocumentPath("/docs/sale_invoice")).toBe(false);
    expect(isNewDocumentPath("/docs/sale_invoice/SI-0024")).toBe(false);
    expect(isNewDocumentPath("/sales/import")).toBe(false);
  });
});
