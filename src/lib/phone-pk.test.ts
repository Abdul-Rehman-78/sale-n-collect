import { describe, expect, it } from "vitest";
import { INVALID_MOBILE_MESSAGE, parsePkMobile } from "./phone-pk";

const invalid = { ok: false, message: INVALID_MOBILE_MESSAGE };

describe("parsePkMobile", () => {
  it("treats null, undefined, and whitespace as blank", () => {
    expect(parsePkMobile(null)).toEqual({ ok: true, blank: true });
    expect(parsePkMobile(undefined)).toEqual({ ok: true, blank: true });
    expect(parsePkMobile("")).toEqual({ ok: true, blank: true });
    expect(parsePkMobile("   ")).toEqual({ ok: true, blank: true });
  });

  it.each(["03001234567", "3001234567", "+92 300 1234567", "+923001234567", "92 300 1234567"])(
    "normalizes %s to E.164",
    (input) => {
      expect(parsePkMobile(input)).toEqual({ ok: true, blank: false, e164: "+923001234567" });
    },
  );

  it.each([
    ["+971 50 123 4567", "+971501234567"],
    ["00971 50 123 4567", "+971501234567"],
    ["+44 (0) 7911 123456", "+447911123456"],
    ["+1 (236) 881-2555", "+12368812555"],
    ["056 123 4567", "+966561234567"],
  ])("accepts international number %s as %s", (input, e164) => {
    expect(parsePkMobile(input)).toEqual({ ok: true, blank: false, e164 });
  });

  it.each(["0211111111", "12345", "03001234", "030012345678", "abc"])("rejects %s", (input) => {
    expect(parsePkMobile(input)).toEqual(invalid);
  });
});
