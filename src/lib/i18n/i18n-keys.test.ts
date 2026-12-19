import { describe, expect, it } from "vitest";
import { buildNavMessages } from "@/lib/i18n/nav-messages";
import { NAV_UR } from "@/lib/i18n/nav-ur";
import { NAV_UR_AR } from "@/lib/i18n/nav-ur-ar";
import { STATIC_EN } from "@/lib/i18n/static-en";
import { STATIC_UR } from "@/lib/i18n/static-ur";
import { STATIC_UR_AR } from "@/lib/i18n/static-ur-ar";

function sortedKeys(obj: Record<string, string>) {
  return Object.keys(obj).sort();
}

describe("i18n dictionary parity", () => {
  const enStatic = sortedKeys(STATIC_EN);
  const navUrKeys = sortedKeys(NAV_UR);

  it("STATIC_UR matches STATIC_EN keys", () => {
    expect(sortedKeys(STATIC_UR)).toEqual(enStatic);
    for (const key of enStatic) {
      expect(STATIC_UR[key]?.trim()).not.toBe("");
    }
  });

  it("STATIC_UR_AR matches STATIC_EN keys", () => {
    expect(sortedKeys(STATIC_UR_AR)).toEqual(enStatic);
    for (const key of enStatic) {
      expect(STATIC_UR_AR[key]?.trim()).not.toBe("");
    }
  });

  it("NAV_UR_AR matches NAV_UR keys", () => {
    expect(sortedKeys(NAV_UR_AR)).toEqual(navUrKeys);
    for (const key of navUrKeys) {
      expect(NAV_UR_AR[key]?.trim()).not.toBe("");
    }
  });

  it("full ur-ar catalog covers nav + static", () => {
    const enFull = { ...buildNavMessages(), ...STATIC_EN };
    const urArFull = { ...buildNavMessages(), ...NAV_UR_AR, ...STATIC_UR_AR };
    for (const key of Object.keys(enFull)) {
      expect(urArFull[key]?.trim(), `missing ur-ar: ${key}`).not.toBe("");
    }
  });
});
