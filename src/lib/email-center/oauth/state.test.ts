import { describe, expect, it } from "vitest";

import { createFakeDb } from "./test-db";
import {
  consumePendingOauthState,
  generateOauthState,
  OAUTH_STATE_TTL_MS,
  OauthStateError,
  savePendingOauthState,
} from "./state";

const T0 = new Date("2026-11-07T10:00:00.000Z");

function codeOf(run: () => Promise<unknown>): Promise<string> {
  return run().then(
    () => "",
    (err: unknown) => (err instanceof OauthStateError ? err.code : `other:${String(err)}`),
  );
}

describe("pending OAuth state", () => {
  it("generates a unique URL-safe state on each call", () => {
    const first = generateOauthState();
    expect(first).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(generateOauthState()).not.toBe(first);
  });

  it("stores the verifier with an expiry ten minutes after the sign-in starts", async () => {
    const db = createFakeDb();
    const result = await savePendingOauthState(
      { tenantId: "tenant-a", createdBy: "user-1", state: "state-1", codeVerifier: "verifier-1", now: T0 },
      db.client,
    );
    const expectedExpiry = new Date(T0.getTime() + OAUTH_STATE_TTL_MS).toISOString();
    expect(OAUTH_STATE_TTL_MS).toBe(10 * 60 * 1000);
    expect(result.expiresAt).toBe(expectedExpiry);
    expect(db.tables.EmailOauthPendingState[0]).toMatchObject({
      state: "state-1",
      tenantId: "tenant-a",
      provider: "gmail",
      codeVerifier: "verifier-1",
      createdBy: "user-1",
      expiresAt: expectedExpiry,
    });
  });

  it("consumes a state exactly once", async () => {
    const db = createFakeDb();
    await savePendingOauthState(
      { tenantId: "tenant-a", createdBy: "user-1", state: "state-1", codeVerifier: "verifier-1", now: T0 },
      db.client,
    );
    const consumed = await consumePendingOauthState({ state: "state-1", tenantId: "tenant-a", now: T0 }, db.client);
    expect(consumed).toEqual({ codeVerifier: "verifier-1", createdBy: "user-1" });
    expect(db.tables.EmailOauthPendingState).toHaveLength(0);

    const replay = await codeOf(() =>
      consumePendingOauthState({ state: "state-1", tenantId: "tenant-a", now: T0 }, db.client),
    );
    expect(replay).toBe("state_invalid");
  });

  it("rejects a state that was never issued", async () => {
    const db = createFakeDb();
    const code = await codeOf(() =>
      consumePendingOauthState({ state: "unknown", tenantId: "tenant-a", now: T0 }, db.client),
    );
    expect(code).toBe("state_invalid");
  });

  it("rejects an expired state and removes it", async () => {
    const db = createFakeDb();
    await savePendingOauthState(
      { tenantId: "tenant-a", createdBy: "user-1", state: "state-1", codeVerifier: "verifier-1", now: T0 },
      db.client,
    );
    const later = new Date(T0.getTime() + OAUTH_STATE_TTL_MS + 1000);
    const code = await codeOf(() =>
      consumePendingOauthState({ state: "state-1", tenantId: "tenant-a", now: later }, db.client),
    );
    expect(code).toBe("state_expired");
    expect(db.tables.EmailOauthPendingState).toHaveLength(0);
  });

  it("does not consume a state issued to another tenant", async () => {
    const db = createFakeDb();
    await savePendingOauthState(
      { tenantId: "tenant-a", createdBy: "user-1", state: "state-1", codeVerifier: "verifier-1", now: T0 },
      db.client,
    );
    const code = await codeOf(() =>
      consumePendingOauthState({ state: "state-1", tenantId: "tenant-b", now: T0 }, db.client),
    );
    expect(code).toBe("state_invalid");
    expect(db.tables.EmailOauthPendingState).toHaveLength(1);
  });

  it("prunes expired rows for the provider when a new sign-in starts", async () => {
    const stale = new Date(T0.getTime() - 60_000).toISOString();
    const db = createFakeDb({
      EmailOauthPendingState: [
        { state: "old", tenantId: "tenant-a", provider: "gmail", codeVerifier: "v", createdBy: "u", expiresAt: stale },
      ],
    });
    await savePendingOauthState(
      { tenantId: "tenant-a", createdBy: "user-1", state: "fresh", codeVerifier: "verifier-2", now: T0 },
      db.client,
    );
    const states = db.tables.EmailOauthPendingState.map((row) => row.state);
    expect(states).toEqual(["fresh"]);
  });
});
