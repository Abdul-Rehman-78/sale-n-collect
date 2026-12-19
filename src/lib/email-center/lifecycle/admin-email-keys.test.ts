import { describe, expect, it } from "vitest";
import { PERMISSION_CATALOG } from "@/lib/permissions/catalog";
import { ADMIN_EMAIL_PERMISSION_KEYS } from "./admin-email-keys";

function isEmailCatalogKey(key: string): boolean {
  return key.startsWith("settings.email.") || key === "email.inbox.view";
}

describe("ADMIN_EMAIL_PERMISSION_KEYS", () => {
  it("equals the catalog's settings.email.* and email.inbox.view keys", () => {
    const catalogKeys = PERMISSION_CATALOG.map((entry) => String(entry.key))
      .filter(isEmailCatalogKey)
      .sort();
    expect([...ADMIN_EMAIL_PERMISSION_KEYS].sort()).toEqual(catalogKeys);
  });

  it("has no duplicate keys", () => {
    expect(new Set(ADMIN_EMAIL_PERMISSION_KEYS).size).toBe(ADMIN_EMAIL_PERMISSION_KEYS.length);
  });
});
