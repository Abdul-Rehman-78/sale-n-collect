import { describe, expect, it } from "vitest";
import { isMailboxBackgroundSyncEnabled } from "./background-sync";

describe("isMailboxBackgroundSyncEnabled", () => {
  it("is paused unless explicitly turned on", () => {
    expect(isMailboxBackgroundSyncEnabled({})).toBe(false);
    expect(isMailboxBackgroundSyncEnabled({ EMAIL_INBOX_BACKGROUND_SYNC: "" })).toBe(false);
    expect(isMailboxBackgroundSyncEnabled({ EMAIL_INBOX_BACKGROUND_SYNC: "off" })).toBe(false);
    expect(isMailboxBackgroundSyncEnabled({ EMAIL_INBOX_BACKGROUND_SYNC: "true" })).toBe(false);
  });

  it("resumes with 'on' in any case, ignoring whitespace", () => {
    expect(isMailboxBackgroundSyncEnabled({ EMAIL_INBOX_BACKGROUND_SYNC: "on" })).toBe(true);
    expect(isMailboxBackgroundSyncEnabled({ EMAIL_INBOX_BACKGROUND_SYNC: " ON " })).toBe(true);
  });
});
