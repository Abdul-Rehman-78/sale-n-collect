import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { EMAIL_CENTER_ORG_EN } from "@/lib/i18n/email-center-org-en";
import { EMAIL_CENTER_ORG_UR } from "@/lib/i18n/email-center-org-ur";
import { EMAIL_CENTER_ORG_UR_AR } from "@/lib/i18n/email-center-org-ur-ar";

const PLACEHOLDER = /\{(\w+)\}/g;

function placeholders(text: string): string[] {
  return [...text.matchAll(PLACEHOLDER)].map((match) => match[1]!).sort();
}

describe("email control center org copy", () => {
  const enKeys = Object.keys(EMAIL_CENTER_ORG_EN).sort();

  it("keeps Roman Urdu and Arabic-script Urdu keys identical to English", () => {
    expect(Object.keys(EMAIL_CENTER_ORG_UR).sort()).toEqual(enKeys);
    expect(Object.keys(EMAIL_CENTER_ORG_UR_AR).sort()).toEqual(enKeys);
  });

  it("has no empty values in any locale", () => {
    for (const dictionary of [EMAIL_CENTER_ORG_EN, EMAIL_CENTER_ORG_UR, EMAIL_CENTER_ORG_UR_AR]) {
      for (const key of enKeys) {
        expect(dictionary[key]?.trim(), key).not.toBe("");
      }
    }
  });

  it("keeps the same interpolation placeholders in every locale", () => {
    for (const key of enKeys) {
      const expected = placeholders(EMAIL_CENTER_ORG_EN[key]!);
      expect(placeholders(EMAIL_CENTER_ORG_UR[key]!), `ur ${key}`).toEqual(expected);
      expect(placeholders(EMAIL_CENTER_ORG_UR_AR[key]!), `ur-ar ${key}`).toEqual(expected);
    }
  });
});

const ORG_SOURCE_DIRS = [
  "src/components/email-center/org",
  "src/app/(erp)/settings/email",
  "src/components/email-center/ui",
];

/** Every emailOrg.* key that the org UI or its server action uses must exist in English, and in both locales. */
describe("email control center org copy coverage", () => {
  it("has English and both locales for every key the org UI uses", () => {
    const root = process.cwd();
    const used = new Set<string>();
    const files = [...ORG_SOURCE_DIRS.map((dir) => join(root, dir)), join(root, "src/actions/email-center/org.ts")];
    for (const entry of files) {
      const paths = statSync(entry).isDirectory()
        ? readdirSync(entry).filter((name) => /\.(ts|tsx)$/.test(name) && !name.endsWith(".test.ts")).map((name) => join(entry, name))
        : [entry];
      for (const path of paths) {
        for (const match of readFileSync(path, "utf8").matchAll(/"(emailOrg\.[A-Za-z0-9_.]+)"/g)) used.add(match[1]!);
      }
    }
    for (const key of used) {
      expect(EMAIL_CENTER_ORG_EN[key], `en ${key}`).toBeTruthy();
      expect(EMAIL_CENTER_ORG_UR[key], `ur ${key}`).toBeTruthy();
      expect(EMAIL_CENTER_ORG_UR_AR[key], `ur-ar ${key}`).toBeTruthy();
    }
  });
});
