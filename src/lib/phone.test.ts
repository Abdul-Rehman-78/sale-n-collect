import { describe, expect, it } from "vitest";
import {
  detectPhoneCountryFromDigits,
  DISPLAY_PHONE_INVALID_MESSAGE,
  displayPhoneInputError,
  formatDisplayPhone,
  formatDisplayPhoneInput,
  formatPhoneInputAsYouType,
  normalizeDisplayPhone,
  isValidPakistanMobile,
  isValidPhone,
  isValidSaudiMobile,
  normalizePhone,
  toWhatsAppApi,
} from "./phone";

describe("normalizePhone", () => {
  it("normalizes common Pakistan mobile inputs to E.164", () => {
    expect(normalizePhone("03001234567")).toBe("+923001234567");
    expect(normalizePhone("3001234567")).toBe("+923001234567");
    expect(normalizePhone("03351234567")).toBe("+923351234567");
    expect(normalizePhone("3351234567")).toBe("+923351234567");
    expect(normalizePhone("+923001234567")).toBe("+923001234567");
    expect(normalizePhone("92 300 1234567")).toBe("+923001234567");
  });

  it("normalizes common Saudi mobile inputs to E.164", () => {
    expect(normalizePhone("0561234567")).toBe("+966561234567");
    expect(normalizePhone("561234567")).toBe("+966561234567");
    expect(normalizePhone("+966561234567")).toBe("+966561234567");
    expect(normalizePhone("966 56 1234567")).toBe("+966561234567");
  });

  it("accepts explicit international E.164 numbers", () => {
    expect(normalizePhone("+14155552671")).toBe("+14155552671");
    expect(isValidPhone("+14155552671")).toBe(true);
    expect(normalizePhone("+971 50 123 4567")).toBe("+971501234567");
    expect(normalizePhone("+44 7911 123456")).toBe("+447911123456");
  });

  it("accepts 00-prefixed and pasted international formats from any country", () => {
    expect(normalizePhone("00971 50 123 4567")).toBe("+971501234567");
    expect(normalizePhone("0044 7911 123456")).toBe("+447911123456");
    expect(normalizePhone("0092 300 1234567")).toBe("+923001234567");
    expect(normalizePhone("+1 (236) 881-2555")).toBe("+12368812555");
    expect(normalizePhone("+44 (0) 7911 123456")).toBe("+447911123456");
    expect(normalizePhone("+1.236.881.2555")).toBe("+12368812555");
    expect(normalizePhone("\u202A+971 50 123 4567\u202C")).toBe("+971501234567");
    expect(normalizePhone("tel:+971 50 123 4567")).toBe("+971501234567");
    expect(normalizePhone("٠٣١١٧٦٥٤٣٢١")).toBe("+923117654321");
    expect(isValidPhone("+1 (236) 881-2555")).toBe(true);
    expect(isValidPhone("00971 50 123 4567")).toBe(true);
  });

  it("rejects trailing letters, double plus, punctuation-only, or emojis in phone numbers", () => {
    expect(isValidPhone("+1 (236) 881-2555 call")).toBe(false);
    expect(isValidPhone("03001234567😀")).toBe(false);
    expect(isValidPhone("0300😀")).toBe(false);
    expect(isValidPhone("++923001234567")).toBe(false);
    expect(isValidPhone("+92+3001234567")).toBe(false);
    expect(isValidPhone("---")).toBe(false);
    expect(displayPhoneInputError("++92")).toBe(DISPLAY_PHONE_INVALID_MESSAGE);
  });

  it("rejects landline-style numbers", () => {
    expect(isValidPakistanMobile("0211234567")).toBe(false);
    expect(isValidPhone("0211234567")).toBe(false);
    expect(() => normalizePhone("0211234567")).toThrow(/Invalid phone number/);
  });
});

describe("detectPhoneCountryFromDigits", () => {
  it("detects Pakistan and Saudi prefixes from local patterns", () => {
    expect(detectPhoneCountryFromDigits("0335")).toBe("PK");
    expect(detectPhoneCountryFromDigits("335")).toBe("PK");
    expect(detectPhoneCountryFromDigits("92300")).toBe("PK");
    expect(detectPhoneCountryFromDigits("056")).toBe("SA");
    expect(detectPhoneCountryFromDigits("56")).toBe("SA");
    expect(detectPhoneCountryFromDigits("96656")).toBe("SA");
  });

  it("returns null before a prefix can be inferred", () => {
    expect(detectPhoneCountryFromDigits("0")).toBeNull();
    expect(detectPhoneCountryFromDigits("")).toBeNull();
  });
});

describe("formatPhoneInputAsYouType", () => {
  it("prefixes Pakistan local mobile input with +92", () => {
    expect(formatPhoneInputAsYouType("0335")).toBe("+92 335");
    expect(formatPhoneInputAsYouType("335")).toBe("+92 335");
    expect(formatPhoneInputAsYouType("03351234567")).toBe("+92 3351234567");
  });

  it("prefixes Saudi local mobile input with +966", () => {
    expect(formatPhoneInputAsYouType("056")).toBe("+966 56");
    expect(formatPhoneInputAsYouType("56")).toBe("+966 56");
    expect(formatPhoneInputAsYouType("0561234567")).toBe("+966 561234567");
  });

  it("leaves email-shaped input unchanged", () => {
    expect(formatPhoneInputAsYouType("rep@example.com")).toBe("rep@example.com");
  });

  it("keeps partial leading zero until country is known", () => {
    expect(formatPhoneInputAsYouType("0")).toBe("0");
    expect(formatPhoneInputAsYouType("00")).toBe("00");
  });

  it("cleans pasted international punctuation and 00-prefixed numbers", () => {
    expect(formatPhoneInputAsYouType("+1 (236) 881-2555")).toBe("+12368812555");
    expect(formatPhoneInputAsYouType("00971 50 123 4567")).toBe("+971501234567");
    expect(formatPhoneInputAsYouType("0092 300 1234567")).toBe("+92 3001234567");
  });
});

describe("isValidSaudiMobile", () => {
  it("accepts Saudi mobile numbers", () => {
    expect(isValidSaudiMobile("0561234567")).toBe(true);
    expect(isValidSaudiMobile("561234567")).toBe(true);
  });
});

describe("toWhatsAppApi", () => {
  it("strips the leading plus for Meta send format", () => {
    expect(toWhatsAppApi("+923001234567")).toBe("923001234567");
    expect(toWhatsAppApi("+966561234567")).toBe("966561234567");
  });
});

describe("formatDisplayPhoneInput", () => {
  it("groups a Pakistan mobile as it is typed", () => {
    expect(formatDisplayPhoneInput("0303")).toBe("+92 303");
    expect(formatDisplayPhoneInput("03039742521")).toBe("+92 303 9742521");
    expect(formatDisplayPhoneInput("+92 303 9742521")).toBe("+92 303 9742521");
    expect(formatDisplayPhoneInput("3039742521")).toBe("+92 303 9742521");
  });

  it("groups a Saudi mobile as it is typed", () => {
    expect(formatDisplayPhoneInput("056")).toBe("+966 56");
    expect(formatDisplayPhoneInput("0561234567")).toBe("+966 56 123 4567");
  });
});

describe("display phone validation", () => {
  it("allows a blank or unfinished Pakistan number", () => {
    expect(displayPhoneInputError("")).toBeNull();
    expect(displayPhoneInputError("+92 303")).toBeNull();
    expect(displayPhoneInputError("0")).toBeNull();
  });

  it("rejects a landline and an over-long mobile", () => {
    expect(displayPhoneInputError("021")).toBe(DISPLAY_PHONE_INVALID_MESSAGE);
    expect(displayPhoneInputError("+92 303 974252199")).toBe(DISPLAY_PHONE_INVALID_MESSAGE);
    expect(normalizeDisplayPhone("0211111111")).toEqual({
      ok: false,
      message: DISPLAY_PHONE_INVALID_MESSAGE,
    });
  });

  it("normalizes a valid mobile to display format", () => {
    expect(normalizeDisplayPhone("")).toEqual({ ok: true, value: "" });
    expect(normalizeDisplayPhone("03039742521")).toEqual({ ok: true, value: "+92 303 9742521" });
    expect(normalizeDisplayPhone("+966561234567")).toEqual({ ok: true, value: "+966 56 123 4567" });
    expect(normalizeDisplayPhone("+1 (236) 881-2555")).toEqual({ ok: true, value: "+12368812555" });
    expect(normalizeDisplayPhone("00971 50 123 4567")).toEqual({ ok: true, value: "+971501234567" });
    expect(displayPhoneInputError("00")).toBeNull();
    expect(displayPhoneInputError("00971")).toBeNull();
  });
});

describe("formatDisplayPhone", () => {
  it("formats E.164 for display", () => {
    expect(formatDisplayPhone("+923001234567")).toBe("0300 1234567");
    expect(formatDisplayPhone("+966561234567")).toBe("056 123 4567");
  });
});
