import { afterEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ mailboxDb: vi.fn(), check: vi.fn(), syncAccount: vi.fn() }));
vi.mock("@/lib/mailbox/server", () => ({ mailboxDb: db.mailboxDb, check: db.check }));
vi.mock("@/lib/mailbox/providers", () => ({ syncAccount: db.syncAccount }));
vi.mock("@/lib/cpu-meter", () => ({ meterRoute: (_label: string, handler: unknown) => handler }));

import { POST } from "./route";

const request = (token?: string) =>
  new Request("http://localhost/api/mailbox/sync", {
    method: "POST",
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });

describe("POST /api/mailbox/sync", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  it("still rejects calls without the tick secret", async () => {
    vi.stubEnv("EMAIL_TICK_SECRET", "secret");
    expect((await (POST as (r: Request) => Promise<Response>)(request())).status).toBe(401);
  });

  it("does nothing, and never touches the database, while background sync is paused", async () => {
    vi.stubEnv("EMAIL_TICK_SECRET", "secret");
    vi.stubEnv("EMAIL_INBOX_BACKGROUND_SYNC", "");
    const response = await (POST as (r: Request) => Promise<Response>)(request("secret"));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ processed: 0, paused: true });
    expect(db.mailboxDb).not.toHaveBeenCalled();
    expect(db.syncAccount).not.toHaveBeenCalled();
  });
});
