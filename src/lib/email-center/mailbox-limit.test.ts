import { describe, expect, it } from "vitest";
import {
  CUSTOM_IMAP_MAILBOX_LIMIT,
  IMAP_MAILBOX_LIMIT_MESSAGE,
  atMailboxLimit,
  isMailboxLimitMessage,
  mailboxAddRefusal,
} from "./mailbox-limit";

describe("custom IMAP mailbox limit", () => {
  it("uses the same limit and message as the organization screen", () => {
    expect(CUSTOM_IMAP_MAILBOX_LIMIT).toBe(10);
    expect(IMAP_MAILBOX_LIMIT_MESSAGE).toBe("Up to 10 mailboxes can be connected.");
  });

  it("matches the limit text in both server forms", () => {
    expect(isMailboxLimitMessage("Up to 10 mailboxes can be connected.")).toBe(true);
    expect(isMailboxLimitMessage("maximum of 10 custom imap mailboxes reached")).toBe(true);
    expect(isMailboxLimitMessage("Check the highlighted fields.")).toBe(false);
    expect(isMailboxLimitMessage(null)).toBe(false);
  });

  it("maps a limit refusal carried in the mailbox field error to the limit code", () => {
    // The connection service returns the generic check message at the top level and the limit on "mailbox".
    expect(
      mailboxAddRefusal({
        message: "Check the highlighted fields.",
        fieldErrors: { mailbox: "Up to 10 mailboxes can be connected." },
      }),
    ).toEqual({ code: "mailbox_limit", message: IMAP_MAILBOX_LIMIT_MESSAGE });
  });

  it("maps a limit refusal sent as the top-level message", () => {
    expect(mailboxAddRefusal({ message: "Up to 10 mailboxes can be connected." }).code).toBe("mailbox_limit");
  });

  it("keeps other refusals on the generic failure code with their own message", () => {
    expect(mailboxAddRefusal({ message: "Check the highlighted fields.", fieldErrors: { mailbox: "Host is required." } })).toEqual({
      code: "failed",
      message: "Host is required.",
    });
    expect(mailboxAddRefusal({})).toEqual({ code: "failed", message: "The mailbox could not be added." });
  });

  it("is at the limit from the tenth mailbox", () => {
    expect(atMailboxLimit(9)).toBe(false);
    expect(atMailboxLimit(10)).toBe(true);
  });
});
