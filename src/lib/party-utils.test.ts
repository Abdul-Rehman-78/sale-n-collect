import { describe, expect, it } from "vitest";
import { filterPartiesForDocumentEditor } from "@/lib/party-utils";

describe("filterPartiesForDocumentEditor", () => {
  const sandboxCustomer = {
    id: "c1",
    kind: "customer",
    name: "FBR Sandbox Unregistered Buyer",
  };
  const realCustomer = { id: "c2", kind: "customer", name: "Karachi Retail Mart" };
  const vendor = { id: "v1", kind: "vendor", name: "Pak Distributors" };

  it("hides FBR sandbox fixture customers for production pickers", () => {
    const out = filterPartiesForDocumentEditor([sandboxCustomer, realCustomer, vendor], false);
    expect(out.map((p) => p.id)).toEqual(["c2", "v1"]);
  });

  it("keeps sandbox customers when superadmin sandbox testing is active", () => {
    const out = filterPartiesForDocumentEditor([sandboxCustomer, realCustomer], true);
    expect(out).toHaveLength(2);
  });

  it("always includes the document buyer even when sandbox fixtures are hidden", () => {
    const out = filterPartiesForDocumentEditor([sandboxCustomer, realCustomer], false, ["c1"]);
    expect(out.map((p) => p.id)).toEqual(["c1", "c2"]);
  });
});
