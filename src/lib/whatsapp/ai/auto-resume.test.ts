import { describe, expect, it } from "vitest";
import { AI_AUTO_RESUME_MS, autoResumeAt, isAutoResumeDue } from "./auto-resume";

const since = "2026-11-01T10:00:00.000Z";
const sinceMs = Date.parse(since);

describe("isAutoResumeDue", () => {
  it("is not due just before 24 hours", () => {
    expect(isAutoResumeDue(since, sinceMs + AI_AUTO_RESUME_MS - 1)).toBe(false);
  });

  it("is due exactly at 24 hours", () => {
    expect(isAutoResumeDue(since, sinceMs + AI_AUTO_RESUME_MS)).toBe(true);
  });

  it("is due well after 24 hours", () => {
    expect(isAutoResumeDue(since, sinceMs + 3 * AI_AUTO_RESUME_MS)).toBe(true);
  });

  it("is never due without a clock", () => {
    expect(isAutoResumeDue(null, sinceMs + AI_AUTO_RESUME_MS * 10)).toBe(false);
    expect(isAutoResumeDue(undefined, sinceMs + AI_AUTO_RESUME_MS * 10)).toBe(false);
  });

  it("is never due for an invalid timestamp", () => {
    expect(isAutoResumeDue("not-a-date", sinceMs + AI_AUTO_RESUME_MS * 10)).toBe(false);
  });
});

describe("autoResumeAt", () => {
  it("returns the moment 24 hours after the flag was set", () => {
    expect(autoResumeAt(since)).toBe("2026-11-02T10:00:00.000Z");
  });

  it("returns null without a clock or for an invalid timestamp", () => {
    expect(autoResumeAt(null)).toBeNull();
    expect(autoResumeAt("not-a-date")).toBeNull();
  });
});
