import { describe, expect, it } from "vitest";
import { PLATFORM_SMTP_PRESETS, platformPresetForHost } from "./smtp-presets";

describe("platform SMTP presets", () => {
  it("offers Hostinger, GoDaddy, Gmail and Outlook, in that order", () => {
    expect(PLATFORM_SMTP_PRESETS.map((preset) => preset.id)).toEqual(["hostinger", "godaddy", "gmail", "outlook"]);
  });

  it("uses implicit TLS on 465 for Gmail and matches it by host", () => {
    const gmail = platformPresetForHost(" SMTP.Gmail.com ");
    expect(gmail?.id).toBe("gmail");
    expect(gmail?.port).toBe(465);
    expect(gmail?.secure).toBe(true);
  });

  it("returns undefined for a company host, so Company keeps the typed server", () => {
    expect(platformPresetForHost("mail.acme.pk")).toBeUndefined();
    expect(platformPresetForHost("")).toBeUndefined();
  });
});
