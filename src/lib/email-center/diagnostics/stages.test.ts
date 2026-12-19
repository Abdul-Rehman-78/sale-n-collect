import { describe, expect, it } from "vitest";
import { capabilitiesForConnectionKey, isKnownConnectionKey, stagesForConnectionKey } from "./stages";

describe("stagesForConnectionKey", () => {
  it.each([
    ["managed_send", ["auth", "delivery_confirmation", "from_domain"]],
    ["resend_send", ["auth", "delivery_confirmation", "from_domain"]],
    ["smtp_send", ["smtp_auth", "delivery_confirmation"]],
    ["outlook_send", ["smtp_auth", "delivery_confirmation"]],
    ["resend_receiving", ["receiving_credential", "webhook_observation"]],
    ["imap_mailbox:box-1", ["imap_read", "imap_challenge"]],
    ["platform_resend_send", ["auth", "delivery_confirmation", "from_domain"]],
    ["platform_smtp_send", ["smtp_auth", "delivery_confirmation"]],
    ["platform_resend_receiving", ["receiving_credential", "webhook_observation"]],
  ])("%s runs its stages in order", (key, expected) => {
    expect(stagesForConnectionKey(key)).toEqual(expected);
  });

  it("returns no stages for unknown or malformed keys", () => {
    expect(stagesForConnectionKey("nope")).toEqual([]);
    expect(stagesForConnectionKey("imap_mailbox:")).toEqual([]);
    expect(stagesForConnectionKey("imap_mailbox:a b")).toEqual([]);
  });
});

describe("isKnownConnectionKey and capabilities", () => {
  it("accepts fixed, platform and IMAP keys only", () => {
    expect(isKnownConnectionKey("resend_send")).toBe(true);
    expect(isKnownConnectionKey("platform_smtp_send")).toBe(true);
    expect(isKnownConnectionKey("imap_mailbox:abc")).toBe(true);
    expect(isKnownConnectionKey("sendgrid_send")).toBe(false);
  });

  it("declares send for send routes and mailbox or webhook capabilities otherwise", () => {
    expect(capabilitiesForConnectionKey("smtp_send")).toEqual(["send"]);
    expect(capabilitiesForConnectionKey("gmail_mailbox")).toEqual(["mailbox_read"]);
    expect(capabilitiesForConnectionKey("resend_receiving")).toEqual(["webhook_receive"]);
    expect(capabilitiesForConnectionKey("imap_mailbox:abc")).toEqual(["mailbox_read"]);
  });
});
