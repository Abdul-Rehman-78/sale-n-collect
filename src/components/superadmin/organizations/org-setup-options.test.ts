import { describe, expect, it } from "vitest";
import { SMTP_PRESET_COPY_KEYS } from "@/components/email-center/org/smtp-preset-copy";
import { SMTP_PRESETS } from "@/lib/email-center/smtp-presets";
import { findOrgSetupOption, orgSetupOptions, smtpPresetOptions } from "./org-setup-options";

describe("orgSetupOptions", () => {
  const options = orgSetupOptions();

  it("lists Resend first, then one SMTP row per preset, then Custom SMTP", () => {
    expect(options.map((option) => option.id)).toEqual([
      "resend_send",
      ...SMTP_PRESETS.map((preset) => `smtp_send_${preset.id}`),
      "smtp_send_custom",
    ]);
  });

  it("has exactly one SMTP row without a preset, the Custom SMTP row", () => {
    const generic = options.filter((option) => option.kind === "smtp_send" && !option.preset);
    expect(generic.map((option) => option.id)).toEqual(["smtp_send_custom"]);
  });

  it("keeps the Resend row unchanged", () => {
    expect(options[0]).toMatchObject({
      kind: "resend_send",
      label: "emailSuper.company.route.resend_send",
      description: "emailSuper.org.setup_resend_description",
      provider: "resend",
    });
    expect(options[0].preset).toBeUndefined();
  });

  it("gives each preset its logo provider, label and hint keys", () => {
    for (const option of smtpPresetOptions()) {
      const preset = option.preset;
      expect(preset).toBeDefined();
      expect(option.kind).toBe("smtp_send");
      expect(option.provider).toBe(preset?.provider);
      expect(option.label).toBe(SMTP_PRESET_COPY_KEYS[preset!.id].label);
      expect(option.description).toBe(SMTP_PRESET_COPY_KEYS[preset!.id].hint);
    }
  });

  it("opens the Hostinger row with its own host, port and TLS", () => {
    const hostinger = findOrgSetupOption(options, "smtp_send_hostinger");
    expect(hostinger?.preset).toMatchObject({ host: "smtp.hostinger.com", port: 465, secure: true });
  });

  it("returns undefined for an unknown row id", () => {
    expect(findOrgSetupOption(options, "smtp_send")).toBeUndefined();
  });
});
