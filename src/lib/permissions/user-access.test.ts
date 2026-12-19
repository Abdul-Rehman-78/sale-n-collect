import { describe, expect, it } from "vitest";
import {
  accessMapDiff,
  adminKeepsAccessControl,
  companyAllowsKey,
  normalizeUserAccessPatch,
  userAccessMap,
} from "@/lib/permissions/user-access";

const INVOICE_VIEW = "sales.sale_invoice.view";
const INVOICE_POST = "sales.sale_invoice.post";
const INVOICE_FISCAL = "sales.sale_invoice.fiscalize";
const ACCESS_MANAGE = "settings.access.manage";
const ACCESS_VIEW = "settings.access.view";
const USAGE_VIEW = "settings.usage.view";

describe("userAccessMap", () => {
  it("admins start with every key on unless a row turns it off", () => {
    const map = userAccessMap("admin", [{ permissionKey: INVOICE_FISCAL, enabled: false }]);
    expect(map[INVOICE_VIEW]).toBe(true);
    expect(map[INVOICE_FISCAL]).toBe(false);
    expect(map[USAGE_VIEW]).toBe(true);
  });

  it("staff start with only auto keys on, so admin-managed and usage keys stay off", () => {
    const map = userAccessMap("staff", []);
    expect(map[INVOICE_VIEW]).toBe(true);
    expect(map[INVOICE_FISCAL]).toBe(false);
    expect(map[ACCESS_MANAGE]).toBe(false);
    expect(map[ACCESS_VIEW]).toBe(false);
    expect(map[USAGE_VIEW]).toBe(false);
  });

  it("settings.usage.view respects company org policy gating", () => {
    expect(companyAllowsKey(USAGE_VIEW, { [USAGE_VIEW]: false })).toBe(false);
    expect(companyAllowsKey(USAGE_VIEW, { [USAGE_VIEW]: true })).toBe(true);
  });

  it("staff rows turn a key on", () => {
    const map = userAccessMap("staff", [{ permissionKey: INVOICE_FISCAL, enabled: true }]);
    expect(map[INVOICE_FISCAL]).toBe(true);
  });
});

describe("normalizeUserAccessPatch", () => {
  it("Approve enables View, Post and Fiscalize for staff", () => {
    const map = normalizeUserAccessPatch(userAccessMap("staff", []), { "sales.sale_invoice.approve_fiscalize": true });
    for (const key of [INVOICE_VIEW, INVOICE_POST, INVOICE_FISCAL, "sales.sale_invoice.approve_fiscalize"]) expect(map[key]).toBe(true);
  });
  it.each([INVOICE_VIEW, INVOICE_POST, INVOICE_FISCAL])("disabling %s disables Approve", (key) => {
    expect(normalizeUserAccessPatch(userAccessMap("admin", []), { [key]: false })["sales.sale_invoice.approve_fiscalize"]).toBe(false);
  });
  it("disabling Approve leaves posting and fiscalize assigned but requires review", () => {
    const map = normalizeUserAccessPatch(userAccessMap("admin", []), { "sales.sale_invoice.approve_fiscalize": false });
    expect(map[INVOICE_POST]).toBe(true);
    expect(map[INVOICE_FISCAL]).toBe(true);
  });
  it("turning a screen off turns its actions off", () => {
    const current = userAccessMap("admin", []);
    const next = normalizeUserAccessPatch(current, { [INVOICE_VIEW]: false });
    expect(next[INVOICE_VIEW]).toBe(false);
    expect(next[INVOICE_POST]).toBe(false);
    expect(next[INVOICE_FISCAL]).toBe(false);
  });

  it("turning an action on turns its screen on", () => {
    const current = userAccessMap("staff", []);
    const off = normalizeUserAccessPatch(current, { [INVOICE_VIEW]: false });
    const next = normalizeUserAccessPatch(off, { [INVOICE_POST]: true });
    expect(next[INVOICE_VIEW]).toBe(true);
    expect(next[INVOICE_POST]).toBe(true);
  });

  it("turning a screen on keeps its actions as they were", () => {
    const current = userAccessMap("staff", [{ permissionKey: INVOICE_POST, enabled: false }]);
    const next = normalizeUserAccessPatch(current, { [INVOICE_VIEW]: true });
    expect(next[INVOICE_POST]).toBe(false);
  });
});

describe("accessMapDiff", () => {
  it("returns only the keys that changed", () => {
    const before = { a: true, b: false };
    const after = { a: true, b: true };
    expect(accessMapDiff(before, after)).toEqual({});
  });
});

describe("adminKeepsAccessControl", () => {
  it("is false when the admin lost access control", () => {
    const access = userAccessMap("admin", [{ permissionKey: ACCESS_MANAGE, enabled: false }]);
    expect(adminKeepsAccessControl(access)).toBe(false);
  });

  it("is true for a full-access admin", () => {
    expect(adminKeepsAccessControl(userAccessMap("admin", []))).toBe(true);
  });
});
