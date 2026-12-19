import { describe, expect, it } from "vitest";
import { normalizeOrgPermissionPatch } from "@/lib/permissions/org-update-rules";

describe("normalizeOrgPermissionPatch", () => {
  it("disables child actions when a view is turned off", () => {
    const current: Record<string, boolean> = {
      "sales.sale_invoice.view": true,
      "sales.sale_invoice.create": true,
      "sales.sale_invoice.fiscalize": true,
    };

    const next = normalizeOrgPermissionPatch(current, {
      "sales.sale_invoice.view": false,
    });

    expect(next["sales.sale_invoice.view"]).toBe(false);
    expect(next["sales.sale_invoice.create"]).toBe(false);
    expect(next["sales.sale_invoice.fiscalize"]).toBe(false);
  });

  it("enables all child actions when a view is turned on", () => {
    const current: Record<string, boolean> = {
      "sales.sale_invoice.view": false,
      "sales.sale_invoice.create": false,
      "sales.sale_invoice.fiscalize": false,
      "sales.sale_invoice.post": false,
    };

    const next = normalizeOrgPermissionPatch(current, {
      "sales.sale_invoice.view": true,
    });

    expect(next["sales.sale_invoice.view"]).toBe(true);
    expect(next["sales.sale_invoice.create"]).toBe(true);
    expect(next["sales.sale_invoice.fiscalize"]).toBe(true);
    expect(next["sales.sale_invoice.post"]).toBe(true);
  });

  it("keeps view on when a child action is turned off", () => {
    const current: Record<string, boolean> = {
      "sales.sale_invoice.view": true,
      "sales.sale_invoice.create": true,
      "sales.sale_invoice.post": true,
    };

    const next = normalizeOrgPermissionPatch(current, {
      "sales.sale_invoice.create": false,
    });

    expect(next["sales.sale_invoice.view"]).toBe(true);
    expect(next["sales.sale_invoice.create"]).toBe(false);
    expect(next["sales.sale_invoice.post"]).toBe(true);
  });

  it("enables parent view when an action is turned on", () => {
    const current: Record<string, boolean> = {
      "sales.sale_invoice.view": false,
      "sales.sale_invoice.post": false,
    };

    const next = normalizeOrgPermissionPatch(current, {
      "sales.sale_invoice.post": true,
    });

    expect(next["sales.sale_invoice.view"]).toBe(true);
    expect(next["sales.sale_invoice.post"]).toBe(true);
  });
});
