import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  cookieValue: "valid-cookie" as string | undefined,
  verifyCookie: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: () => (m.cookieValue ? { value: m.cookieValue } : undefined),
  }),
}));

vi.mock("@/lib/session-cookie", () => ({
  SESSION_COOKIE: "jadeedx_session",
  verifySessionCookie: m.verifyCookie,
}));

vi.mock("@/lib/supabase/server", () => ({
  getSupabaseServiceRole: () => ({ rpc: m.rpc }),
}));

vi.mock("@/lib/cpu-meter", () => ({
  meterCpu: async (_label: string, fn: () => Promise<Response>) => fn(),
}));

import { POST } from "./route";

describe("POST /api/workspace/activity", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    m.cookieValue = "valid-cookie";
    m.verifyCookie.mockReturnValue({ sub: "user-1", sv: 2, exp: 9999999999 });
    m.rpc.mockResolvedValue({ data: true, error: null });
  });

  it("returns 401 when session cookie is missing or invalid", async () => {
    m.verifyCookie.mockReturnValue(null);
    const req = new Request("http://localhost/api/workspace/activity", {
      method: "POST",
      body: JSON.stringify({ dayKey: "2026-11-23", deltaSeconds: 60 }),
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
    expect(m.rpc).not.toHaveBeenCalled();
  });

  it("returns 400 for invalid dayKey or out-of-range deltaSeconds", async () => {
    const badDay = new Request("http://localhost/api/workspace/activity", {
      method: "POST",
      body: JSON.stringify({ dayKey: "23-11-2026", deltaSeconds: 60 }),
    });
    expect((await POST(badDay)).status).toBe(400);

    const impossibleDate = new Request("http://localhost/api/workspace/activity", {
      method: "POST",
      body: JSON.stringify({ dayKey: "2026-02-31", deltaSeconds: 60 }),
    });
    expect((await POST(impossibleDate)).status).toBe(400);

    const tooLarge = new Request("http://localhost/api/workspace/activity", {
      method: "POST",
      body: JSON.stringify({ dayKey: "2026-11-23", deltaSeconds: 5000 }),
    });
    expect((await POST(tooLarge)).status).toBe(400);
    expect(m.rpc).not.toHaveBeenCalled();
  });

  it("calls record_user_activity_pulse once with verified sub + sv and returns 204", async () => {
    const req = new Request("http://localhost/api/workspace/activity", {
      method: "POST",
      body: JSON.stringify({ dayKey: "2026-11-23", deltaSeconds: 180 }),
    });
    const res = await POST(req);
    expect(res.status).toBe(204);
    expect(m.rpc).toHaveBeenCalledTimes(1);
    expect(m.rpc).toHaveBeenCalledWith("record_user_activity_pulse", {
      p_user_id: "user-1",
      p_session_version: 2,
      p_day_key: "2026-11-23",
      p_delta_seconds: 180,
    });
  });
});
