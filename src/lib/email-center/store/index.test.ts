import { describe, expect, it, vi } from "vitest";
import { createEmailCenterStores } from "./index";

vi.mock("@/lib/supabase/server", () => ({
  getSupabaseServiceRole: () => {
    throw new Error("service role must not be read at construction time");
  },
}));

describe("createEmailCenterStores", () => {
  it("bundles every store without reading the service-role client until a query runs", () => {
    const stores = createEmailCenterStores();

    expect(Object.keys(stores).sort()).toEqual(
      [
        "connections",
        "imap",
        "inboundRoutes",
        "mailboxSync",
        "messages",
        "providers",
        "settings",
        "suppressions",
      ].sort(),
    );
    expect(typeof stores.settings.getCompanySettings).toBe("function");
    expect(typeof stores.connections.activateSendRoute).toBe("function");
    expect(typeof stores.inboundRoutes.findApprovedRouteForAddress).toBe("function");
    expect(typeof stores.mailboxSync.acquireLock).toBe("function");
  });
});
