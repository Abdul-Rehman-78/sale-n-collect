import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const steps = vi.hoisted(() => ({
  processDocumentEmailQueue: vi.fn(),
  runDueEmailAutomations: vi.fn(),
  runDueMailboxSyncs: vi.fn(),
}));

vi.mock("@/lib/email-center/mailbox/tick-sync", () => ({
  runDueMailboxSyncs: steps.runDueMailboxSyncs,
}));

vi.mock("@/lib/document-email/send-document-email", () => ({
  processDocumentEmailQueue: steps.processDocumentEmailQueue,
}));

vi.mock("@/lib/collections/email-billing/service", () => ({
  runDueEmailAutomations: steps.runDueEmailAutomations,
}));

import { POST, dynamic, maxDuration, runtime } from "./route";

const SECRET = "tick-secret-for-tests-0123456789";

function tickRequest(authorization?: string): Request {
  const headers: Record<string, string> = {};
  if (authorization !== undefined) headers.authorization = authorization;
  return new Request("https://erp.test/api/internal/email/tick", { method: "POST", headers });
}

beforeEach(() => {
  vi.stubEnv("EMAIL_TICK_SECRET", SECRET);
  // These tests cover the mailbox sync step running; the paused default is covered in lifecycle/tick.test.ts.
  vi.stubEnv("EMAIL_INBOX_BACKGROUND_SYNC", "on");
  steps.processDocumentEmailQueue.mockReset().mockResolvedValue(3);
  steps.runDueEmailAutomations.mockReset().mockResolvedValue({ ran: 2, sent: 5, failed: 1, skipped: 0 });
  steps.runDueMailboxSyncs.mockReset().mockResolvedValue({ candidates: 1, synced: 1, skipped: 0, failed: 0, deferred: 0 });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("email tick route", () => {
  it("exports node runtime, a 300 second budget and force-dynamic", () => {
    expect(runtime).toBe("nodejs");
    expect(maxDuration).toBe(300);
    expect(dynamic).toBe("force-dynamic");
  });

  it("returns 503 when EMAIL_TICK_SECRET is unset and never runs the steps", async () => {
    vi.stubEnv("EMAIL_TICK_SECRET", "");
    const response = await POST(tickRequest(`Bearer ${SECRET}`));
    expect(response.status).toBe(503);
    expect(steps.processDocumentEmailQueue).not.toHaveBeenCalled();
    expect(steps.runDueEmailAutomations).not.toHaveBeenCalled();
  });

  it("returns 401 when the Authorization header is missing", async () => {
    const response = await POST(tickRequest());
    expect(response.status).toBe(401);
    expect(steps.processDocumentEmailQueue).not.toHaveBeenCalled();
  });

  it("returns 401 for a wrong token, a wrong scheme and a prefix of the secret", async () => {
    for (const header of [
      "Bearer wrong-secret",
      `Basic ${SECRET}`,
      `Bearer ${SECRET.slice(0, 10)}`,
      `Bearer ${SECRET}x`,
      "Bearer ",
    ]) {
      const response = await POST(tickRequest(header));
      expect(response.status).toBe(401);
    }
    expect(steps.runDueEmailAutomations).not.toHaveBeenCalled();
  });

  it("runs every step and returns counts with no secret in the body", async () => {
    const response = await POST(tickRequest(`Bearer ${SECRET}`));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toEqual({
      ok: true,
      steps: {
        documentQueue: { ok: true, processed: 3 },
        emailBilling: { ok: true, ran: 2, sent: 5, failed: 1, skipped: 0 },
        mailboxSync: { ok: true, candidates: 1, synced: 1, skipped: 0, failed: 0, deferred: 0 },
      },
    });
    expect(JSON.stringify(body)).not.toContain(SECRET);
  });

  it("still runs the billing step when the document queue step throws", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    steps.processDocumentEmailQueue.mockRejectedValue(new Error("queue down"));

    const response = await POST(tickRequest(`Bearer ${SECRET}`));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.ok).toBe(false);
    expect(body.steps.documentQueue).toEqual({ ok: false, error: "step_failed" });
    expect(body.steps.emailBilling).toEqual({ ok: true, ran: 2, sent: 5, failed: 1, skipped: 0 });
    expect(steps.runDueEmailAutomations).toHaveBeenCalledTimes(1);
  });

  it("still reports the document queue when the billing step throws", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    steps.runDueEmailAutomations.mockRejectedValue(new Error("billing down"));

    const response = await POST(tickRequest(`Bearer ${SECRET}`));
    const body = await response.json();
    expect(body.ok).toBe(false);
    expect(body.steps.documentQueue).toEqual({ ok: true, processed: 3 });
    expect(body.steps.emailBilling).toEqual({ ok: false, error: "step_failed" });
  });
});
