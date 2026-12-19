import { describe, expect, it } from "vitest";
import type { PermissionKey } from "./catalog";
import { canMutatePartyFromDocument } from "./catalog-mutate";
import type { ResolvedPermissions } from "./types";

function permissions(keys: PermissionKey[]): ResolvedPermissions {
  return { keys: new Set(keys), isSuperadminBypass: false };
}

describe("canMutatePartyFromDocument", () => {
  it("allows sale invoice create without maintain.customers.create", () => {
    const resolved = permissions(["sales.sale_invoice.create" as PermissionKey]);
    expect(
      canMutatePartyFromDocument(resolved, "customer", { type: "sale_invoice" }),
    ).toBe(true);
  });

  it("denies customer inline create without document or maintain permission", () => {
    const resolved = permissions(["sales.sale_invoice.create" as PermissionKey]);
    expect(canMutatePartyFromDocument(resolved, "customer")).toBe(false);
  });

  it("allows vendor inline create from purchase invoice draft", () => {
    const resolved = permissions(["purchases.purchase_invoice.create" as PermissionKey]);
    expect(
      canMutatePartyFromDocument(resolved, "vendor", { type: "purchase_invoice" }),
    ).toBe(true);
  });

  it("prefers maintain.customers.create when present", () => {
    const resolved = permissions(["maintain.customers.create" as PermissionKey]);
    expect(canMutatePartyFromDocument(resolved, "customer")).toBe(true);
  });
});
