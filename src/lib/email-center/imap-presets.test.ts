import { describe, expect, it } from "vitest";

import {
  IMAP_PORT,
  IMAP_PRESETS,
  getImapPreset,
  imapPresetIdForHost,
  suggestedImapHostForSmtpHost,
} from "./imap-presets";

describe("IMAP presets", () => {
  it("lists Hostinger, GoDaddy, Outlook, Gmail and Custom", () => {
    expect(IMAP_PRESETS.map((preset) => preset.id)).toEqual(["hostinger", "godaddy", "outlook", "gmail", "custom"]);
  });

  it("uses port 993 with TLS on for every preset", () => {
    for (const preset of IMAP_PRESETS) {
      expect(preset.port).toBe(IMAP_PORT);
      expect(preset.port).toBe(993);
      expect(preset.secure).toBe(true);
    }
  });

  it("uses the Salesflow Outlook host", () => {
    expect(getImapPreset("outlook")?.host).toBe("outlook.office365.com");
  });

  it("leaves the Custom host empty for the user to type", () => {
    expect(getImapPreset("custom")?.host).toBe("");
  });

  it("maps host names to a preset, with unknown hosts as Custom", () => {
    expect(imapPresetIdForHost("smtp.hostinger.com")).toBe("hostinger");
    expect(imapPresetIdForHost("smtpout.secureserver.net")).toBe("godaddy");
    expect(imapPresetIdForHost("smtp.office365.com")).toBe("outlook");
    expect(imapPresetIdForHost("mail.example.com")).toBe("custom");
    expect(imapPresetIdForHost("")).toBe("custom");
  });
});

describe("suggested IMAP host from the SMTP host", () => {
  it("maps each vendor SMTP host to its IMAP host", () => {
    expect(suggestedImapHostForSmtpHost("smtp.hostinger.com")).toBe("imap.hostinger.com");
    expect(suggestedImapHostForSmtpHost("smtpout.secureserver.net")).toBe("imap.secureserver.net");
    expect(suggestedImapHostForSmtpHost("smtp.office365.com")).toBe("outlook.office365.com");
  });

  it("maps a generic smtp. host to imap. and returns null when nothing matches", () => {
    expect(suggestedImapHostForSmtpHost("smtp.example.com")).toBe("imap.example.com");
    expect(suggestedImapHostForSmtpHost("mail.example.com")).toBeNull();
    expect(suggestedImapHostForSmtpHost("")).toBeNull();
  });
});
