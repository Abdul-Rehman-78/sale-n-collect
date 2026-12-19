import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ auth: vi.fn(), sync: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ requireSuperadmin: state.auth }));
vi.mock("@/lib/whatsapp/template-sync", () => ({ loadWhatsAppTemplateSnapshot: state.sync }));
vi.mock("@/actions/superadmin-template-test", () => ({}));

import { POST } from "./route";

describe("template sync read route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.auth.mockResolvedValue({ id: "superadmin" });
    state.sync.mockResolvedValue({ templates: [], error: null });
  });
  const request = (body: unknown) => new Request("http://localhost/api/superadmin/templates/read", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

  it("requires a superadmin before resolving the requested company", async () => {
    state.auth.mockRejectedValue(new Error("unauthorized"));
    await expect(POST(request({ kind: "whatsapp-sync", tenantId: "another-company" }))).rejects.toThrow("unauthorized");
    expect(state.sync).not.toHaveBeenCalled();
  });

  it("passes the scope and force flag to the account resolver", async () => {
    const response = await POST(request({ kind: "whatsapp-sync", tenantId: " company-a ", force: true }));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(state.sync).toHaveBeenCalledWith("company-a", true);
  });

  it("rejects oversized company identifiers", async () => {
    const response = await POST(request({ kind: "whatsapp-sync", tenantId: "x".repeat(201) }));
    expect(response.status).toBe(400);
    expect(state.sync).not.toHaveBeenCalled();
  });
});
