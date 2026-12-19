import { describe, expect, it } from "vitest";
import {
  applyApiKeysChange,
  applySecretChange,
  buildResendFallbacks,
  parseFallbackSlots,
  buildResendReceivingCredentials,
  buildResendSendCredentials,
  buildSmtpCredentials,
  currentApiKey,
  currentApiKeys,
  fromNameIsValid,
  parseApiKeyLines,
  parseSecretChange,
  smtpPublicFields,
} from "./secret-changes";

const KEEP = { action: "keep" } as const;
const REMOVE = { action: "remove" } as const;

describe("parseApiKeyLines", () => {
  it("splits one key per line, trims, drops blanks and removes duplicates", () => {
    expect(parseApiKeyLines("  re_a \r\n\nre_b\nre_a\n   \n")).toEqual(["re_a", "re_b"]);
  });

  it("returns nothing for a blank textarea", () => {
    expect(parseApiKeyLines(" \n  ")).toEqual([]);
  });
});

describe("currentApiKeys and applyApiKeysChange", () => {
  it("keeps every stored key on keep and falls back to the legacy key", () => {
    expect(currentApiKeys({ apiKeys: ["re_1", "re_2"] })).toEqual(["re_1", "re_2"]);
    expect(currentApiKeys({ apiKey: "re_legacy" })).toEqual(["re_legacy"]);
    expect(applyApiKeysChange({ apiKeys: ["re_1", "re_2"] }, KEEP)).toEqual({ ok: true, keys: ["re_1", "re_2"] });
  });

  it("replaces the whole list from the textarea lines", () => {
    expect(applyApiKeysChange({ apiKeys: ["re_1"] }, { action: "replace", value: "re_x\nre_y" })).toEqual({
      ok: true,
      keys: ["re_x", "re_y"],
    });
  });

  it("rejects a blank replacement and clears the list on remove", () => {
    expect(applyApiKeysChange({ apiKeys: ["re_1"] }, { action: "replace", value: "  \n " })).toEqual({
      ok: false,
      error: "value_required",
    });
    expect(applyApiKeysChange({ apiKeys: ["re_1"] }, REMOVE)).toEqual({ ok: true, keys: [] });
  });
});

describe("multi-key Resend builds", () => {
  it("stores every key from the textarea as one apiKeys list", () => {
    const result = buildResendSendCredentials(
      { sendWebhookSecret: "whsec_old" },
      { apiKey: { action: "replace", value: "re_a\nre_b" }, sendWebhookSecret: KEEP },
    );
    expect(result).toEqual({
      ok: true,
      payload: { apiKeys: ["re_a", "re_b"], sendWebhookSecret: "whsec_old" },
    });
  });

  it("keeps all stored keys when the textarea is left alone", () => {
    const result = buildResendReceivingCredentials(
      { apiKeys: ["re_1", "re_2"], webhookSecret: "whsec_r" },
      { apiKey: KEEP, webhookSecret: KEEP },
    );
    expect(result).toEqual({ ok: true, payload: { apiKeys: ["re_1", "re_2"], webhookSecret: "whsec_r" } });
  });
});

describe("applySecretChange", () => {
  it("keeps the current value", () => {
    expect(applySecretChange("stored", KEEP)).toEqual({ ok: true, value: "stored" });
    expect(applySecretChange(null, KEEP)).toEqual({ ok: true, value: null });
  });

  it("replaces with a trimmed value and rejects a blank replacement", () => {
    expect(applySecretChange("old", { action: "replace", value: "  new  " })).toEqual({ ok: true, value: "new" });
    expect(applySecretChange("old", { action: "replace", value: "   " })).toEqual({
      ok: false,
      error: "value_required",
    });
  });

  it("removes the value", () => {
    expect(applySecretChange("old", REMOVE)).toEqual({ ok: true, value: null });
  });
});

describe("parseSecretChange", () => {
  it("accepts the three shapes and rejects anything else", () => {
    expect(parseSecretChange({ action: "keep" })).toEqual({ action: "keep" });
    expect(parseSecretChange({ action: "remove" })).toEqual({ action: "remove" });
    expect(parseSecretChange({ action: "replace", value: "x" })).toEqual({ action: "replace", value: "x" });
    expect(parseSecretChange({ action: "replace", value: 12 })).toBeNull();
    expect(parseSecretChange({ action: "rotate" })).toBeNull();
    expect(parseSecretChange("keep")).toBeNull();
    expect(parseSecretChange(undefined)).toBeNull();
  });
});

describe("currentApiKey", () => {
  it("reads the first key, falling back to the legacy single key", () => {
    expect(currentApiKey({ apiKeys: ["re_1", "re_2"] })).toBe("re_1");
    expect(currentApiKey({ apiKeys: ["  ", ""], apiKey: "re_legacy" })).toBe("re_legacy");
    expect(currentApiKey({})).toBeNull();
  });
});

describe("buildResendSendCredentials", () => {
  const current = { apiKeys: ["re_old"], sendWebhookSecret: "whsec_old", extra: "kept" };

  it("keeps the stored key and webhook secret on keep", () => {
    const result = buildResendSendCredentials(current, { apiKey: KEEP, sendWebhookSecret: KEEP });
    expect(result).toEqual({
      ok: true,
      payload: { apiKeys: ["re_old"], sendWebhookSecret: "whsec_old", extra: "kept" },
    });
  });

  it("replaces the key and removes the webhook secret", () => {
    const result = buildResendSendCredentials(current, {
      apiKey: { action: "replace", value: "re_new" },
      sendWebhookSecret: REMOVE,
    });
    expect(result).toEqual({ ok: true, payload: { apiKeys: ["re_new"], extra: "kept" } });
  });

  it("needs a key even when keep is chosen and nothing is stored", () => {
    expect(buildResendSendCredentials({}, { apiKey: KEEP, sendWebhookSecret: KEEP })).toEqual({
      ok: false,
      missing: ["apiKey"],
    });
  });

  it("clears the stored key list on remove and saves an empty list", () => {
    expect(
      buildResendSendCredentials(
        { apiKeys: ["re_1", "re_2"], sendWebhookSecret: "whsec_1" },
        { apiKey: { action: "remove" }, sendWebhookSecret: KEEP },
      ),
    ).toEqual({ ok: true, payload: { apiKeys: [], sendWebhookSecret: "whsec_1" } });
  });

  it("drops the legacy single key on remove and saves an empty list", () => {
    expect(
      buildResendSendCredentials(
        { apiKey: "re_legacy_0001", sendWebhookSecret: "whsec_1" },
        { apiKey: REMOVE, sendWebhookSecret: KEEP },
      ),
    ).toEqual({ ok: true, payload: { apiKeys: [], sendWebhookSecret: "whsec_1" } });
  });

  it("still rejects a blank replacement key, even with keys stored", () => {
    expect(
      buildResendSendCredentials(
        { apiKeys: ["re_old_key_0001"], sendWebhookSecret: "whsec_1" },
        { apiKey: { action: "replace", value: "  \n " }, sendWebhookSecret: KEEP },
      ),
    ).toEqual({ ok: false, missing: ["apiKey"] });
  });

  it("reports a blank replacement secret as missing", () => {
    expect(
      buildResendSendCredentials(current, {
        apiKey: KEEP,
        sendWebhookSecret: { action: "replace", value: " " },
      }),
    ).toEqual({ ok: false, missing: ["sendWebhookSecret"] });
  });
});

describe("buildResendReceivingCredentials", () => {
  it("needs both the key and the webhook signing secret", () => {
    expect(buildResendReceivingCredentials({}, { apiKey: KEEP, webhookSecret: KEEP })).toEqual({
      ok: false,
      missing: ["apiKey", "webhookSecret"],
    });
  });

  it("builds the payload when both are present", () => {
    const result = buildResendReceivingCredentials(
      { apiKeys: ["re_r"], webhookSecret: "whsec_r" },
      { apiKey: { action: "replace", value: "re_r2" }, webhookSecret: KEEP },
    );
    expect(result).toEqual({ ok: true, payload: { apiKeys: ["re_r2"], webhookSecret: "whsec_r" } });
  });

  it("removing the stored receiving key is a valid save with no key, and keeps the webhook secret", () => {
    const result = buildResendReceivingCredentials(
      { apiKeys: ["re_r"], webhookSecret: "whsec_r" },
      { apiKey: REMOVE, webhookSecret: KEEP },
    );
    expect(result).toEqual({ ok: true, payload: { apiKeys: [], webhookSecret: "whsec_r" } });
  });

  it("removing the stored webhook secret is a valid save and keeps the key", () => {
    const result = buildResendReceivingCredentials(
      { apiKeys: ["re_r"], webhookSecret: "whsec_r" },
      { apiKey: KEEP, webhookSecret: REMOVE },
    );
    expect(result).toEqual({ ok: true, payload: { apiKeys: ["re_r"] } });
  });

  it("removing both secrets saves an empty receiving payload without a Missing error", () => {
    const result = buildResendReceivingCredentials(
      { apiKeys: ["re_r"], webhookSecret: "whsec_r" },
      { apiKey: REMOVE, webhookSecret: REMOVE },
    );
    expect(result).toEqual({ ok: true, payload: { apiKeys: [] } });
  });

  it("still requires a non-empty replacement key and secret", () => {
    const blankKey = buildResendReceivingCredentials(
      { apiKeys: ["re_r"], webhookSecret: "whsec_r" },
      { apiKey: { action: "replace", value: "   " }, webhookSecret: KEEP },
    );
    expect(blankKey).toEqual({ ok: false, missing: ["apiKey"] });

    const blankSecret = buildResendReceivingCredentials(
      { apiKeys: ["re_r"], webhookSecret: "whsec_r" },
      { apiKey: KEEP, webhookSecret: { action: "replace", value: " " } },
    );
    expect(blankSecret).toEqual({ ok: false, missing: ["webhookSecret"] });
  });

  it("still reports a missing key when keep is chosen and nothing is stored", () => {
    expect(buildResendReceivingCredentials({ webhookSecret: "whsec_r" }, { apiKey: KEEP, webhookSecret: KEEP })).toEqual({
      ok: false,
      missing: ["apiKey"],
    });
  });
});

describe("buildSmtpCredentials", () => {
  const input = { host: " smtp.acme.test ", port: 587, secure: false, username: "mailer", password: KEEP };

  it("keeps the stored password on keep", () => {
    expect(buildSmtpCredentials({ password: "stored" }, input)).toEqual({
      ok: true,
      payload: { password: "stored", host: "smtp.acme.test", port: 587, secure: false, username: "mailer" },
    });
  });

  it("requires a password when none is stored", () => {
    expect(buildSmtpCredentials({}, input)).toEqual({ ok: false, missing: ["password"] });
  });

  it("rejects a port outside 1 to 65535 or not a whole number", () => {
    expect(buildSmtpCredentials({ password: "p" }, { ...input, port: 0 })).toEqual({ ok: false, missing: ["port"] });
    expect(buildSmtpCredentials({ password: "p" }, { ...input, port: 70000 })).toEqual({
      ok: false,
      missing: ["port"],
    });
    expect(buildSmtpCredentials({ password: "p" }, { ...input, port: 587.5 })).toEqual({
      ok: false,
      missing: ["port"],
    });
  });

  it("exposes only non-secret fields for display", () => {
    expect(smtpPublicFields({ host: "h", port: 465, secure: true, username: "u", password: "secret" })).toEqual({
      host: "h",
      port: 465,
      secure: true,
      username: "u",
    });
    expect(JSON.stringify(smtpPublicFields({ password: "secret" }))).not.toContain("secret");
  });
});

describe("From name on platform sends", () => {
  const RESEND_KEEP = { apiKey: KEEP, sendWebhookSecret: KEEP } as const;
  const SMTP = { host: "smtp.acme.test", port: 587, secure: false, username: "mailer", password: KEEP } as const;

  it("trims and stores the From name next to the Resend keys", () => {
    expect(buildResendSendCredentials({ apiKeys: ["re_1"] }, { ...RESEND_KEEP, fromName: "  Ops Desk  " })).toEqual({
      ok: true,
      payload: { apiKeys: ["re_1"], fromName: "Ops Desk" },
    });
  });

  it("trims and stores the From name next to the SMTP fields", () => {
    expect(buildSmtpCredentials({ password: "p" }, { ...SMTP, fromName: " Mailer " })).toEqual({
      ok: true,
      payload: { password: "p", host: "smtp.acme.test", port: 587, secure: false, username: "mailer", fromName: "Mailer" },
    });
  });

  it("keeps the stored From name when the field is not sent", () => {
    expect(buildResendSendCredentials({ apiKeys: ["re_1"], fromName: "Old" }, RESEND_KEEP)).toEqual({
      ok: true,
      payload: { apiKeys: ["re_1"], fromName: "Old" },
    });
    expect(buildSmtpCredentials({ password: "p", fromName: "Old" }, SMTP)).toMatchObject({
      ok: true,
      payload: { fromName: "Old" },
    });
  });

  it("clears the stored From name when the value is blank", () => {
    const resend = buildResendSendCredentials({ apiKeys: ["re_1"], fromName: "Old" }, { ...RESEND_KEEP, fromName: "   " });
    expect(resend.ok && "fromName" in resend.payload).toBe(false);
    const smtp = buildSmtpCredentials({ password: "p", fromName: "Old" }, { ...SMTP, fromName: "" });
    expect(smtp.ok && "fromName" in smtp.payload).toBe(false);
  });

  it("accepts exactly 80 characters after trimming and rejects 81", () => {
    const eighty = "a".repeat(80);
    expect(fromNameIsValid(eighty)).toBe(true);
    expect(fromNameIsValid(`  ${eighty}  `)).toBe(true);
    expect(fromNameIsValid("a".repeat(81))).toBe(false);
    expect(buildResendSendCredentials({ apiKeys: ["re_1"] }, { ...RESEND_KEEP, fromName: "a".repeat(81) })).toEqual({
      ok: false,
      missing: ["fromName"],
    });
    expect(buildSmtpCredentials({ password: "p" }, { ...SMTP, fromName: "a".repeat(81) })).toEqual({
      ok: false,
      missing: ["fromName"],
    });
  });

  it("counts code points, not UTF-16 units, so 80 emoji are accepted", () => {
    // Each emoji is two UTF-16 units but one character.
    const emoji = "😀".repeat(80);
    expect(emoji.length).toBe(160);
    expect(fromNameIsValid(emoji)).toBe(true);
    expect(fromNameIsValid("😀".repeat(81))).toBe(false);
  });

  it("adds no From name key when none is sent and none is stored", () => {
    const result = buildResendSendCredentials({}, { apiKey: { action: "replace", value: "re_x" }, sendWebhookSecret: REMOVE });
    expect(result.ok && "fromName" in result.payload).toBe(false);
  });
});

describe("buildResendFallbacks", () => {
  const CURRENT = {
    apiKeys: ["re_primary_00000000001"],
    sendWebhookSecret: "whsec_primary",
    fromName: "Primary",
    fallbacks: [
      { apiKeys: ["re_fb_one_0000000001"], fromEmail: "support@one.test", sendWebhookSecret: "whsec_one" },
    ],
  };
  const NEW = (key: string, fromEmail: string) => ({
    source: null,
    fromEmail,
    apiKey: { action: "replace", value: key } as const,
    sendWebhookSecret: KEEP,
  });

  it("keeps a stored account's key and secret on Keep, and flags nothing as changed", () => {
    const build = buildResendFallbacks(CURRENT, [
      { source: 0, fromEmail: "support@one.test", apiKey: KEEP, sendWebhookSecret: KEEP },
    ]);
    expect(build).toEqual({ ok: true, payload: CURRENT, changed: [] });
  });

  it("adds a new account and flags it for the Resend check; the primary fields stay as they are", () => {
    const build = buildResendFallbacks(CURRENT, [
      { source: 0, fromEmail: "support@one.test", apiKey: KEEP, sendWebhookSecret: KEEP },
      NEW("re_fb_two_0000000002", "support@two.test"),
    ]);
    expect(build.ok && build.changed).toEqual([1]);
    expect(build.ok && build.payload).toMatchObject({
      apiKeys: ["re_primary_00000000001"],
      sendWebhookSecret: "whsec_primary",
      fromName: "Primary",
      fallbacks: [expect.objectContaining({ fromEmail: "support@one.test" }), { apiKeys: ["re_fb_two_0000000002"], fromEmail: "support@two.test" }],
    });
  });

  it("flags an account whose From address changes, and keeps priority order", () => {
    const build = buildResendFallbacks(CURRENT, [
      NEW("re_fb_two_0000000002", "support@two.test"),
      { source: 0, fromEmail: "help@one.test", apiKey: KEEP, sendWebhookSecret: KEEP },
    ]);
    expect(build.ok && build.changed).toEqual([0, 1]);
    expect(build.ok && (build.payload.fallbacks as Array<{ fromEmail: string }>).map((a) => a.fromEmail)).toEqual([
      "support@two.test",
      "help@one.test",
    ]);
  });

  it("removes every account when none are sent, and drops the field", () => {
    const build = buildResendFallbacks(CURRENT, []);
    expect(build.ok && build.payload).not.toHaveProperty("fallbacks");
  });

  it("clears a stored webhook secret on Remove", () => {
    const build = buildResendFallbacks(CURRENT, [
      { source: 0, fromEmail: "support@one.test", apiKey: KEEP, sendWebhookSecret: REMOVE },
    ]);
    expect(build.ok && build.payload.fallbacks).toEqual([{ apiKeys: ["re_fb_one_0000000001"], fromEmail: "support@one.test" }]);
  });

  it("refuses more than three accounts", () => {
    const slots = [1, 2, 3, 4].map((n) => NEW(`re_fb_${n}_000000000${n}`, `s@d${n}.test`));
    expect(buildResendFallbacks(CURRENT, slots)).toEqual({ ok: false, missing: ["fallbacks_max"] });
  });

  it("refuses a missing key, a public-mail or malformed From, and a bad From name", () => {
    const noKey = buildResendFallbacks(CURRENT, [{ source: null, fromEmail: "a@b.test", apiKey: KEEP, sendWebhookSecret: KEEP }]);
    expect(noKey).toEqual({ ok: false, missing: ["fallback_0_apiKey"] });
    expect(buildResendFallbacks(CURRENT, [NEW("re_x_0000000000000", "someone@gmail.com")])).toEqual({
      ok: false,
      missing: ["fallback_0_fromEmail"],
    });
    expect(buildResendFallbacks(CURRENT, [NEW("re_x_0000000000000", "not-an-email")]).ok).toBe(false);
    const longName = { ...NEW("re_x_0000000000000", "a@b.test"), fromName: "x".repeat(81) };
    expect(buildResendFallbacks(CURRENT, [longName])).toEqual({ ok: false, missing: ["fallback_0_fromName"] });
  });

  it("refuses a key repeated among the fallbacks or reused from the primary account", () => {
    const twice = buildResendFallbacks(CURRENT, [NEW("re_dup_0000000000001", "a@b.test"), NEW("re_dup_0000000000001", "c@d.test")]);
    expect(twice).toEqual({ ok: false, missing: ["fallback_1_duplicateKey"] });
    const primary = buildResendFallbacks(CURRENT, [NEW("re_primary_00000000001", "a@b.test")]);
    expect(primary).toEqual({ ok: false, missing: ["fallback_0_duplicateKey"] });
  });
});

describe("parseFallbackSlots", () => {
  it("parses rows and defaults missing secret changes to Keep", () => {
    expect(parseFallbackSlots([{ source: 0, fromEmail: "a@b.test" }, { source: null, fromEmail: "c@d.test", apiKey: { action: "replace", value: "k" } }])).toEqual([
      { source: 0, fromEmail: "a@b.test", fromName: undefined, apiKey: KEEP, sendWebhookSecret: KEEP },
      { source: null, fromEmail: "c@d.test", fromName: undefined, apiKey: { action: "replace", value: "k" }, sendWebhookSecret: KEEP },
    ]);
  });

  it("rejects anything that is not a list of rows", () => {
    expect(parseFallbackSlots("x")).toBeNull();
    expect(parseFallbackSlots([null])).toBeNull();
    expect(parseFallbackSlots([{ source: -1 }])).toBeNull();
    expect(parseFallbackSlots([{ source: "0" }])).toBeNull();
  });
});

describe("buildResendFallbacks keeping extra keys", () => {
  it("keeps every key of an account whose key is kept", () => {
    const current = {
      apiKeys: ["re_main"],
      fallbacks: [{ apiKeys: ["re_a", "re_b"], fromEmail: "a@x.test" }],
    };
    const build = buildResendFallbacks(current, [
      { source: 0, fromEmail: "a@x.test", apiKey: { action: "keep" }, sendWebhookSecret: { action: "keep" } },
    ]);
    expect(build.ok && (build.payload.fallbacks as Array<{ apiKeys: string[] }>)[0]!.apiKeys).toEqual(["re_a", "re_b"]);
  });
});
