import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { EMAIL_CENTER_ORG_EN } from "@/lib/i18n/email-center-org-en";
import { EMAIL_CENTER_ORG_UR_AR } from "@/lib/i18n/email-center-org-ur-ar";
import { EMAIL_CENTER_ORG_UR } from "@/lib/i18n/email-center-org-ur";

import { SmtpSetup, type SmtpFormValues } from "./smtp-setup";

const EMPTY: SmtpFormValues = {
  host: "",
  port: "587",
  secure: false,
  username: "",
  passwordMode: "replace",
  password: "",
};

function render(
  values: Partial<SmtpFormValues>,
  extra: { showPresets?: boolean; selectedPresetId?: "hostinger" | "godaddy" | "outlook" | "gmail" | null } = {},
) {
  return renderToStaticMarkup(
    createElement(SmtpSetup, {
      readOnly: false,
      values: { ...EMPTY, ...values },
      onChange: () => undefined,
      ...extra,
    }),
  );
}

describe("SmtpSetup provider logos", () => {
  it("shows Hostinger, GoDaddy and Outlook as logo cards, with no text labels", () => {
    const html = render({});
    expect(html.match(/aria-label="(Hostinger|GoDaddy|Outlook \/ Microsoft 365)"[^>]*aria-pressed/g)).toHaveLength(3);
    expect(html).toContain('aria-label="Hostinger"');
    expect(html).toContain('aria-label="GoDaddy"');
    expect(html).toContain('aria-label="Outlook / Microsoft 365"');
  });

  it("highlights no logo by default, even when the host is a provider's server", () => {
    const html = render({ host: "smtp.hostinger.com", port: "465", secure: true });
    expect(html).not.toMatch(/aria-pressed="true"/);
  });

  it("highlights the logo the user picked", () => {
    const html = render({ host: "smtp.hostinger.com" }, { selectedPresetId: "hostinger" });
    expect(html).toMatch(/aria-label="Hostinger"[^>]*aria-pressed="true"/);
    expect(html).toMatch(/aria-label="GoDaddy"[^>]*aria-pressed="false"/);
  });

  it("hides the logos when the dialog already names a provider", () => {
    const html = render({ host: "smtp.office365.com" }, { showPresets: false });
    expect(html).not.toContain('aria-label="Hostinger"');
    expect(html).not.toContain('aria-label="Outlook / Microsoft 365"');
  });
});

describe("SmtpSetup port and TLS", () => {
  it("locks TLS on for port 465 and says so", () => {
    const html = render({ port: "465", secure: true });
    expect(html).toContain("Port 465 always uses TLS.");
    expect(html).toMatch(/<input type="checkbox"[^>]*disabled=""/);
  });

  it("leaves TLS editable for another port", () => {
    const html = render({ port: "587", secure: false });
    expect(html).not.toContain("Port 465 always uses TLS.");
    expect(html).not.toMatch(/<input type="checkbox"[^>]*disabled=""/);
  });
});

describe("SMTP help copy", () => {
  const keys = [
    "emailOrg.smtp.explain.host",
    "emailOrg.smtp.explain.port",
    "emailOrg.smtp.explain.tls",
    "emailOrg.smtp.explain.username",
    "emailOrg.smtp.explain.password",
  ] as const;

  it("never names port 587 in the field help, so the Hostinger help matches its 465 default", () => {
    for (const key of keys) {
      expect(EMAIL_CENTER_ORG_EN[key], key).not.toMatch(/587/);
    }
  });

  it("keeps the salesflow Advanced sentence", () => {
    expect(EMAIL_CENTER_ORG_EN["emailOrg.smtp.advancedHelp"]).toBe(
      "Use port 465 with TLS for implicit SSL, or 587 with STARTTLS. Your current send route stays active until verification succeeds.",
    );
  });

  it("has the SMTP copy in English, Roman Urdu and Arabic-script Urdu", () => {
    const smtpKeys = Object.keys(EMAIL_CENTER_ORG_EN).filter((key) => key.startsWith("emailOrg.smtp."));
    expect(smtpKeys.length).toBeGreaterThan(0);
    for (const key of smtpKeys) {
      expect(EMAIL_CENTER_ORG_UR[key]?.trim(), `ur: ${key}`).toBeTruthy();
      expect(EMAIL_CENTER_ORG_UR_AR[key]?.trim(), `ur-ar: ${key}`).toBeTruthy();
    }
  });
});
