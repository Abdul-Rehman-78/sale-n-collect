import { describe, expect, it } from "vitest";

import { EMAIL_CENTER_ORG_EN } from "@/lib/i18n/email-center-org-en";
import { EMAIL_CENTER_ORG_UR } from "@/lib/i18n/email-center-org-ur";
import { EMAIL_CENTER_ORG_UR_AR } from "@/lib/i18n/email-center-org-ur-ar";

import {
  IMAP_PRESET_COPY_KEYS,
  imapVerifyView,
  initialImapSetupMode,
  isAtImapMailboxLimit,
  isImapLimitServerMessage,
  validateImapDraft,
} from "./imap-setup-model";

describe("IMAP setup: choice screen", () => {
  it("offers the reuse choice for a new mailbox when SMTP login exists", () => {
    expect(initialImapSetupMode({ isNew: true, smtpLoginAvailable: true })).toBe("choose");
  });

  it("goes straight to the manual form when no SMTP send login exists", () => {
    expect(initialImapSetupMode({ isNew: true, smtpLoginAvailable: false })).toBe("manual");
  });

  it("opens the manual form when editing a saved mailbox, even if SMTP login exists", () => {
    expect(initialImapSetupMode({ isNew: false, smtpLoginAvailable: true })).toBe("manual");
  });
});

describe("IMAP setup: mailbox limit", () => {
  it("maps the server limit text to the limit message", () => {
    expect(isImapLimitServerMessage("Up to 10 mailboxes can be connected.")).toBe(true);
    expect(isImapLimitServerMessage("Maximum of 10 custom IMAP mailboxes reached")).toBe(true);
  });

  it("does not map unrelated server messages to the limit", () => {
    expect(isImapLimitServerMessage("Check the highlighted details and try again.")).toBe(false);
    expect(isImapLimitServerMessage("")).toBe(false);
    expect(isImapLimitServerMessage(undefined)).toBe(false);
  });

  it("reports the limit only for a new mailbox at the maximum", () => {
    expect(isAtImapMailboxLimit({ isNew: true, mailboxCount: 10, max: 10 })).toBe(true);
    expect(isAtImapMailboxLimit({ isNew: true, mailboxCount: 9, max: 10 })).toBe(false);
    expect(isAtImapMailboxLimit({ isNew: false, mailboxCount: 10, max: 10 })).toBe(false);
  });

  it("has the limit copy in English, Roman Urdu and Arabic-script Urdu with the max placeholder", () => {
    for (const dictionary of [EMAIL_CENTER_ORG_EN, EMAIL_CENTER_ORG_UR, EMAIL_CENTER_ORG_UR_AR]) {
      expect(dictionary["emailOrg.receiving.imap.limit"]).toContain("{max}");
    }
  });
});

describe("IMAP setup: draft validation", () => {
  const base = { host: "imap.example.com", port: "993", username: "ops@example.com", passwordMode: "replace" as const, password: "secret" };

  it("accepts a complete manual draft", () => {
    expect(validateImapDraft({ ...base, mode: "manual" })).toBeNull();
  });

  it("requires a host", () => {
    expect(validateImapDraft({ ...base, host: "  ", mode: "manual" })).toBe("emailOrg.common.required");
  });

  it("rejects a port outside 1 to 65535", () => {
    expect(validateImapDraft({ ...base, port: "70000", mode: "manual" })).toBe("emailOrg.common.error");
    expect(validateImapDraft({ ...base, port: "abc", mode: "manual" })).toBe("emailOrg.common.error");
  });

  it("needs a password when the password is replaced or removed, not when stored", () => {
    expect(validateImapDraft({ ...base, password: "", mode: "manual" })).toBe("emailOrg.common.secretNotBlank");
    expect(validateImapDraft({ ...base, passwordMode: "removed", password: "", mode: "manual" })).toBe("emailOrg.common.secretNotBlank");
    expect(validateImapDraft({ ...base, passwordMode: "stored", password: "", mode: "manual" })).toBeNull();
  });

  it("skips username and password checks when the SMTP login is reused", () => {
    expect(validateImapDraft({ ...base, username: "", password: "", mode: "reuse" })).toBeNull();
  });
});

describe("IMAP setup: check email view", () => {
  const instruction = "Sent a check email to inbox@acme.com. Waiting for it to arrive.";

  it("shows the challenge view when the run waits on imap_challenge", () => {
    const view = imapVerifyView({ status: "waiting", waitingFor: "imap_challenge", message: instruction });
    expect(view).toEqual({ kind: "challenge", instruction });
  });

  it("maps a verified run, a generic waiting run and a failure", () => {
    expect(imapVerifyView({ status: "verified" })).toEqual({ kind: "verified" });
    expect(imapVerifyView({ status: "waiting", waitingFor: "imap_read", message: "wait" })).toEqual({ kind: "waiting", message: "wait" });
    expect(imapVerifyView({ status: "failed", message: "Sign-in failed." })).toEqual({ kind: "failed", message: "Sign-in failed." });
    expect(imapVerifyView({ status: "refused", message: "Not allowed." })).toEqual({ kind: "failed", message: "Not allowed." });
  });
});

describe("IMAP setup: preset copy keys", () => {
  it("has a label and hint key for every preset, in all three locales", () => {
    for (const keys of Object.values(IMAP_PRESET_COPY_KEYS)) {
      for (const key of [keys.label, keys.hint]) {
        expect(EMAIL_CENTER_ORG_EN[key], key).toBeTruthy();
        expect(EMAIL_CENTER_ORG_UR[key], key).toBeTruthy();
        expect(EMAIL_CENTER_ORG_UR_AR[key], key).toBeTruthy();
      }
    }
  });

  it("states port 993 in every IMAP preset hint, and never shows port 587 for Hostinger", () => {
    for (const [id, keys] of Object.entries(IMAP_PRESET_COPY_KEYS)) {
      const hint = EMAIL_CENTER_ORG_EN[keys.hint]!;
      // Custom has no fixed host or port, so its hint does not name 993.
      if (id !== "custom") expect(hint).toMatch(/993/);
      expect(hint).not.toMatch(/587/);
    }
  });
});
