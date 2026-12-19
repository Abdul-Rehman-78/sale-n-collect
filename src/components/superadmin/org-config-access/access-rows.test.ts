import { describe, expect, it } from "vitest";
import { deriveAccessRows } from "./access-rows";

describe("deriveAccessRows", () => {
  it("makes Email editable with the superadmin as owner when superadmin manages it", () => {
    expect(deriveAccessRows({ managementMode: "superadmin_managed" })[0]).toEqual({
      key: "email",
      editable: true,
      owner: "superadmin",
    });
  });

  it("makes Email editable with the organization admin as owner when admin manages it", () => {
    expect(deriveAccessRows({ managementMode: "admin_managed" })[0]).toEqual({
      key: "email",
      editable: true,
      owner: "admin",
    });
  });

  it("keeps WhatsApp and AI read-only with the reason they are managed elsewhere", () => {
    const rows = deriveAccessRows({ managementMode: "superadmin_managed" });
    expect(rows.map((row) => row.key)).toEqual(["email", "whatsapp", "ai"]);
    expect(rows[1]).toEqual({ key: "whatsapp", editable: false, reasonKey: "emailSuper.access.whatsapp_reason" });
    expect(rows[2]).toEqual({ key: "ai", editable: false, reasonKey: "emailSuper.access.ai_reason" });
  });
});
