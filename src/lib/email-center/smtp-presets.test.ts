import { describe, expect, it } from "vitest";
import {
  SMTP_PRESETS,
  applySmtpPortChange,
  getSmtpPreset,
  portForcesTls,
  presetForHost,
  presetToFormValues,
} from "./smtp-presets";

describe("SMTP_PRESETS", () => {
  it("lists the four provider logos in order, with Custom as the no-logo state", () => {
    expect(SMTP_PRESETS.map((preset) => preset.id)).toEqual(["hostinger", "godaddy", "outlook", "gmail"]);
  });

  it("sets host, port and TLS for each provider", () => {
    expect(SMTP_PRESETS.map(({ id, host, port, secure }) => ({ id, host, port, secure }))).toEqual([
      { id: "hostinger", host: "smtp.hostinger.com", port: 465, secure: true },
      { id: "godaddy", host: "smtpout.secureserver.net", port: 465, secure: true },
      { id: "outlook", host: "smtp.office365.com", port: 587, secure: false },
      { id: "gmail", host: "smtp.gmail.com", port: 465, secure: true },
    ]);
  });

  it("uses the logo key for each provider", () => {
    expect(SMTP_PRESETS.map((preset) => preset.provider)).toEqual(["hostinger", "godaddy", "outlook", "gmail"]);
  });

  it("has a label and hint for every preset", () => {
    for (const preset of SMTP_PRESETS) {
      expect(preset.label.trim()).not.toBe("");
      expect(preset.hint.trim()).not.toBe("");
    }
  });

  it("never shows port 587 in the Hostinger or GoDaddy hint", () => {
    for (const id of ["hostinger", "godaddy"]) {
      expect(getSmtpPreset(id)?.hint).not.toMatch(/587/);
    }
  });
});

describe("getSmtpPreset", () => {
  it("returns the matching preset", () => {
    expect(getSmtpPreset("outlook")?.host).toBe("smtp.office365.com");
    expect(getSmtpPreset("hostinger")?.port).toBe(465);
  });

  it("returns undefined for unknown ids, including custom", () => {
    expect(getSmtpPreset("custom")).toBeUndefined();
    expect(getSmtpPreset("gmail")?.host).toBe("smtp.gmail.com");
    expect(getSmtpPreset("")).toBeUndefined();
    expect(getSmtpPreset("HOSTINGER")).toBeUndefined();
  });
});

describe("presetForHost", () => {
  it("finds the tab for a host typed in any case with spaces", () => {
    expect(presetForHost("  SMTP.Hostinger.com ")?.id).toBe("hostinger");
    expect(presetForHost("smtp.office365.com")?.id).toBe("outlook");
  });

  it("returns undefined for a custom host or a blank host", () => {
    expect(presetForHost("mail.acme.pk")).toBeUndefined();
    expect(presetForHost("   ")).toBeUndefined();
  });
});

describe("presetToFormValues", () => {
  it("fills host, port and TLS for a TLS preset", () => {
    expect(presetToFormValues(getSmtpPreset("hostinger")!)).toEqual({
      host: "smtp.hostinger.com",
      port: "465",
      secure: true,
    });
  });

  it("fills host, port and STARTTLS for Outlook", () => {
    expect(presetToFormValues(getSmtpPreset("outlook")!)).toEqual({
      host: "smtp.office365.com",
      port: "587",
      secure: false,
    });
  });
});

describe("portForcesTls", () => {
  it("is true only for port 465", () => {
    expect(portForcesTls("465")).toBe(true);
    expect(portForcesTls(465)).toBe(true);
    expect(portForcesTls("587")).toBe(false);
    expect(portForcesTls("")).toBe(false);
  });
});

describe("applySmtpPortChange", () => {
  it("turns TLS on when the port becomes 465", () => {
    expect(applySmtpPortChange({ secure: false }, "465")).toEqual({ port: "465", secure: true });
  });

  it("keeps TLS as the user set it for any other port", () => {
    expect(applySmtpPortChange({ secure: false }, "587")).toEqual({ port: "587", secure: false });
    expect(applySmtpPortChange({ secure: true }, "587")).toEqual({ port: "587", secure: true });
  });

  it("keeps only digits and at most five of them", () => {
    expect(applySmtpPortChange({ secure: false }, "4 6-5x")).toEqual({ port: "465", secure: true });
    expect(applySmtpPortChange({ secure: false }, "1234567")).toEqual({ port: "12345", secure: false });
  });
});
