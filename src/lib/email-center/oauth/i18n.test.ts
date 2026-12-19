import { describe, expect, it } from "vitest";

import { EMAIL_CENTER_OAUTH_EN } from "@/lib/i18n/email-center-oauth-en";
import { EMAIL_CENTER_OAUTH_UR } from "@/lib/i18n/email-center-oauth-ur";
import { EMAIL_CENTER_OAUTH_UR_AR } from "@/lib/i18n/email-center-oauth-ur-ar";

import { EMAIL_OAUTH_ERROR_CODES, EMAIL_OAUTH_MESSAGES, EMAIL_OAUTH_SUCCESS_MESSAGES } from "./messages";

describe("Gmail OAuth copy", () => {
  it("Urdu and Arabic-script Urdu keys mirror the English module exactly", () => {
    const english = Object.keys(EMAIL_CENTER_OAUTH_EN).sort();
    expect(Object.keys(EMAIL_CENTER_OAUTH_UR).sort()).toEqual(english);
    expect(Object.keys(EMAIL_CENTER_OAUTH_UR_AR).sort()).toEqual(english);
  });

  it("every translated value is non-empty", () => {
    for (const dictionary of [EMAIL_CENTER_OAUTH_UR, EMAIL_CENTER_OAUTH_UR_AR]) {
      for (const value of Object.values(dictionary)) expect(value.trim()).not.toBe("");
    }
  });

  it("has an i18n key for every outcome code and the success messages", () => {
    for (const code of EMAIL_OAUTH_ERROR_CODES) {
      expect(EMAIL_CENTER_OAUTH_EN[`email.oauth.error.${code}`]).toBe(EMAIL_OAUTH_MESSAGES[code]);
    }
    expect(EMAIL_CENTER_OAUTH_EN["email.oauth.success.connected"]).toBe(EMAIL_OAUTH_SUCCESS_MESSAGES.connected);
    expect(EMAIL_CENTER_OAUTH_EN["email.oauth.success.disconnected"]).toBe(EMAIL_OAUTH_SUCCESS_MESSAGES.disconnected);
  });
});
