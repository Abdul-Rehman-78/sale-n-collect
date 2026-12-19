import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ db: {} }));
vi.mock("next/headers", () => ({
  cookies: async () => {
    throw new Error("cookies() must not be read inside a system run");
  },
}));
vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  // Behave like a per-request memo so a leak across runs would show up.
  cache: <T extends (...args: never[]) => unknown>(fn: T): T => {
    let hit: { value: unknown } | null = null;
    return ((...args: never[]) => {
      if (!hit) hit = { value: fn(...args) };
      return hit.value;
    }) as T;
  },
}));

import { resolveRequestSession } from "@/lib/auth/request-session";
import { currentSystemActor, isSystemActorId, runAsSystem } from "@/lib/system-context";
import { currentTenantId } from "@/lib/tenant-scope";

const actor = (tenantId: string) => ({ tenantId, name: "Recurring scheduler", key: "recurring-scheduler" });

describe("runAsSystem", () => {
  it("is invisible outside a run", () => {
    expect(currentSystemActor()).toBeNull();
  });

  it("pins the tenant and a system id for the duration of the callback only", async () => {
    const seen = await runAsSystem(actor("acme"), async () => currentSystemActor());
    expect(seen).toEqual({ tenantId: "acme", id: "system:recurring-scheduler", name: "Recurring scheduler" });
    expect(currentSystemActor()).toBeNull();
  });

  it("refuses the platform tenant, a blank tenant, and a blank key", () => {
    expect(() => runAsSystem(actor("platform"), async () => 1)).toThrow();
    expect(() => runAsSystem(actor("   "), async () => 1)).toThrow();
    expect(() => runAsSystem({ ...actor("acme"), key: " " }, async () => 1)).toThrow();
  });

  it("resolves a tenant-scoped session without reading cookies", async () => {
    const session = await runAsSystem(actor("acme"), () => resolveRequestSession());
    expect(session).toMatchObject({ tenantId: "acme", role: "admin", id: "system:recurring-scheduler" });
    expect(isSystemActorId(session?.id)).toBe(true);
    expect(await runAsSystem(actor("acme"), () => currentTenantId())).toBe("acme");
  });

  it("gives each tenant its own session when one request runs several in turn", async () => {
    const first = await runAsSystem(actor("acme"), () => currentTenantId());
    const second = await runAsSystem(actor("globex"), () => currentTenantId());
    expect(first).toBe("acme");
    expect(second).toBe("globex");
  });

  it("keeps concurrent runs apart", async () => {
    const [a, b] = await Promise.all([
      runAsSystem(actor("acme"), async () => {
        await new Promise((r) => setTimeout(r, 5));
        return currentTenantId();
      }),
      runAsSystem(actor("globex"), async () => currentTenantId()),
    ]);
    expect([a, b]).toEqual(["acme", "globex"]);
  });

  it("does not treat a real user id as a system id", () => {
    expect(isSystemActorId("7b0c0e3a-0000-0000-0000-000000000000")).toBe(false);
    expect(isSystemActorId(null)).toBe(false);
  });
});
