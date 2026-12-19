import { describe, expect, it } from "vitest";
import { formatThreadWhen, threadDateLocale } from "./thread-format";

const SAMPLE_ISO = "2026-11-08T09:30:00.000Z";

describe("threadDateLocale", () => {
  it("uses Western digits for Arabic-script Urdu", () => {
    expect(threadDateLocale("ur-ar")).toBe("ur-PK-u-nu-latn");
  });

  it("uses the en-GB pattern for English and Roman Urdu", () => {
    expect(threadDateLocale("en")).toBe("en-GB");
    expect(threadDateLocale("ur")).toBe("en-GB");
  });

  it("is not the fixed en-PK locale", () => {
    expect(threadDateLocale("en")).not.toBe("en-PK");
  });
});

describe("formatThreadWhen", () => {
  it("returns an empty string for an unparseable date", () => {
    expect(formatThreadWhen("not-a-date", "en")).toBe("");
  });

  it("formats the year in every UI locale", () => {
    expect(formatThreadWhen(SAMPLE_ISO, "en")).toContain("2026");
    expect(formatThreadWhen(SAMPLE_ISO, "ur")).toContain("2026");
    expect(formatThreadWhen(SAMPLE_ISO, "ur-ar")).toContain("2026");
  });

  it("keeps Arabic-Indic digits out of Arabic-script Urdu dates", () => {
    expect(formatThreadWhen(SAMPLE_ISO, "ur-ar")).not.toMatch(/[٠-٩]/);
  });

  it("produces different text for English and Arabic-script Urdu", () => {
    expect(formatThreadWhen(SAMPLE_ISO, "en")).not.toBe(formatThreadWhen(SAMPLE_ISO, "ur-ar"));
  });
});
