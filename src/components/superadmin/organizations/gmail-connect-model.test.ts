import { describe, expect, it } from "vitest";
import { gmailStartHref, isGmailConnectionKey } from "./gmail-connect-model";

describe("gmail connect", () => {
  it("uses the organization's start route with the connection key", () => {
    expect(gmailStartHref("gmail_send")).toBe("/api/email-center/gmail/start?connectionKey=gmail_send");
    expect(gmailStartHref("gmail_mailbox")).toBe("/api/email-center/gmail/start?connectionKey=gmail_mailbox");
  });

  it("accepts only the two Gmail connection keys", () => {
    expect(isGmailConnectionKey("gmail_send")).toBe(true);
    expect(isGmailConnectionKey("gmail_mailbox")).toBe(true);
    expect(isGmailConnectionKey("outlook_send")).toBe(false);
    expect(isGmailConnectionKey("")).toBe(false);
  });
});
