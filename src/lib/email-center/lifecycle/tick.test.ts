import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/document-email/send-document-email", () => ({
  processDocumentEmailQueue: vi.fn(async () => 0),
}));
const dueSyncs = vi.hoisted(() => vi.fn());
vi.mock("@/lib/email-center/mailbox/tick-sync", () => ({ runDueMailboxSyncs: dueSyncs }));
vi.mock("@/lib/collections/email-billing/service", () => ({
  runDueEmailAutomations: vi.fn(async () => ({ ran: 0, sent: 0, failed: 0, skipped: 0 })),
}));

import { defaultEmailTickRunners, runEmailTick, type EmailTickStepRunners } from "./tick";

const COUNTS = { candidates: 1, synced: 1, skipped: 0, failed: 0, deferred: 0 };

function runners(overrides: Partial<EmailTickStepRunners> = {}): EmailTickStepRunners {
  return {
    processDocumentQueue: vi.fn(async () => 2),
    runEmailAutomations: vi.fn(async () => ({ ran: 1, sent: 1, failed: 0, skipped: 0 })),
    runMailboxSyncs: vi.fn(async () => COUNTS),
    ...overrides,
  };
}

describe("runEmailTick", () => {
  it("runs the mailbox sync step after the other steps and reports its counts", async () => {
    const steps = runners();

    const body = await runEmailTick(steps);

    expect(body.ok).toBe(true);
    expect(body.steps.mailboxSync).toEqual({ ok: true, ...COUNTS });
    expect(steps.runMailboxSyncs).toHaveBeenCalledTimes(1);
  });

  it("keeps the other steps running when the mailbox sync throws", async () => {
    const steps = runners({
      runMailboxSyncs: vi.fn(async () => {
        throw new Error("imap down");
      }),
    });
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    const body = await runEmailTick(steps);

    expect(body.ok).toBe(false);
    expect(body.steps.documentQueue).toEqual({ ok: true, processed: 2 });
    expect(body.steps.emailBilling).toMatchObject({ ok: true, ran: 1 });
    expect(body.steps.mailboxSync).toEqual({ ok: false, error: "step_failed" });
    vi.restoreAllMocks();
  });
});

describe("default mailbox sync step (background sync switch)", () => {
  const ZERO = { candidates: 0, synced: 0, skipped: 0, failed: 0, deferred: 0 };

  it("does no mailbox work while paused (the default)", async () => {
    vi.stubEnv("EMAIL_INBOX_BACKGROUND_SYNC", "");
    dueSyncs.mockReset();

    await expect(defaultEmailTickRunners.runMailboxSyncs()).resolves.toEqual(ZERO);
    expect(dueSyncs).not.toHaveBeenCalled();
    vi.unstubAllEnvs();
  });

  it("runs the due mailbox syncs once EMAIL_INBOX_BACKGROUND_SYNC is on", async () => {
    vi.stubEnv("EMAIL_INBOX_BACKGROUND_SYNC", "on");
    dueSyncs.mockReset().mockResolvedValue(COUNTS);

    await expect(defaultEmailTickRunners.runMailboxSyncs()).resolves.toEqual(COUNTS);
    expect(dueSyncs).toHaveBeenCalledTimes(1);
    vi.unstubAllEnvs();
  });
});
