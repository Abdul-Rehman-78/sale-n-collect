import { describe, expect, it } from "vitest";
import { importFailureMessage } from "./import-failure";

describe("import failure messages", () => {
  it("keeps a normal validation message and hides a database or credential error", () => {
    expect(importFailureMessage(new Error("Select a vendor before confirming the draft"))).toBe(
      "Select a vendor before confirming the draft",
    );
    expect(importFailureMessage(new Error("Too many imports. Wait a minute and try again."))).toBe(
      "Too many imports. Wait a minute and try again.",
    );
    const hidden = importFailureMessage(new Error('duplicate key value violates unique constraint "Document_tenant_type_number_uidx" bearer sk-secret'));
    expect(hidden).toMatch(/^Import failed \([0-9a-f]{8}\)\. Try again\.$/);
    expect(hidden).not.toMatch(/bearer|sk-secret|duplicate key/i);
  });
});
