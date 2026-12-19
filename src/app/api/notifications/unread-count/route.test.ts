import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  cookieValue: "valid-cookie" as string | undefined,
  verifyCookie: vi.fn(),
  rpc: vi.fn(),
  resolveSession: vi.fn(),
  count: vi.fn(),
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

vi.mock("@/lib/auth/request-session", () => ({
  resolveRequestSession: m.resolveSession,
}));

vi.mock("@/lib/db", () => ({
  db: { notification: { count: m.count } },
}));

vi.mock("@/lib/notification-count-cache", () => ({
  getCachedUnreadCount: async (_userId: string, load: () => Promise<number>) => load(),
}));

vi.mock("@/lib/cpu-meter", () => ({
  meterRoute: (_label: string, handler: (...args: unknown[]) => Promise<Response>) => handler,
}));

import { resetUnreadRpcMissing } from "@/lib/notification-unread";
import { GET } from "./route";

async function readCount(): Promise<{ status: number; count: number; cache: string | null }> {
  const res = await (GET as unknown as () => Promise<Response>)();
  const body = (await res.json()) as { count: number };
  return { status: res.status, count: body.count, cache: res.headers.get("Cache-Control") };
}

describe("GET /api/notifications/unread-count", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetUnreadRpcMissing();
    m.cookieValue = "valid-cookie";
    m.verifyCookie.mockReturnValue({ sub: "user-1", sv: 2, exp: 9999999999 });
    m.rpc.mockResolvedValue({ data: 4, error: null });
    m.resolveSession.mockResolvedValue({ id: "user-1" });
    m.count.mockResolvedValue(3);
  });

  it("answers 0 without touching the database when the session cookie is invalid", async () => {
    m.verifyCookie.mockReturnValue(null);
    const res = await readCount();
    expect(res).toEqual({ status: 200, count: 0, cache: "no-store" });
    expect(m.rpc).not.toHaveBeenCalled();
    expect(m.count).not.toHaveBeenCalled();
  });

  it("returns the RPC count with the verified user and session version", async () => {
    const res = await readCount();
    expect(res.count).toBe(4);
    expect(m.rpc).toHaveBeenCalledTimes(1);
    expect(m.rpc).toHaveBeenCalledWith("get_session_unread_count", { p_user: "user-1", p_session_version: 2 });
  });

  it("turns -1 (inactive user or stale session version) into 0", async () => {
    m.rpc.mockResolvedValue({ data: -1, error: null });
    expect((await readCount()).count).toBe(0);
  });

  it("falls back to the two reads when the RPC is missing, and skips the RPC afterwards", async () => {
    m.rpc.mockResolvedValue({ data: null, error: { message: "function get_session_unread_count does not exist" } });
    expect((await readCount()).count).toBe(3);
    expect(m.count).toHaveBeenCalledTimes(1);

    m.rpc.mockClear();
    expect((await readCount()).count).toBe(3);
    expect(m.rpc).not.toHaveBeenCalled();
  });

  it("answers 0 when the fallback finds no session", async () => {
    m.rpc.mockRejectedValue(new Error("no service role"));
    m.resolveSession.mockResolvedValue(null);
    expect((await readCount()).count).toBe(0);
  });
});
