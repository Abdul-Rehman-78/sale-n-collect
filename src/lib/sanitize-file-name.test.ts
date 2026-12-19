import { describe, expect, it } from "vitest";
import { contentDispositionHeaderValue, sanitizeFileName } from "./sanitize-file-name";

describe("sanitizeFileName", () => {
  it("strips control characters, quotes, and backslashes", () => {
    expect(sanitizeFileName('a"b\\c\r\n.pdf')).toBe("abc.pdf");
  });
  it("falls back when the cleaned name is empty", () => {
    expect(sanitizeFileName("")).toBe("document");
    expect(sanitizeFileName("...", "fallback")).toBe("fallback");
  });
});

describe("contentDispositionHeaderValue", () => {
  it("returns a plain filename parameter for ASCII names", () => {
    expect(contentDispositionHeaderValue("inline", "invoice.pdf")).toBe('inline; filename="invoice.pdf"');
  });
  it("is always safe to pass to the Headers constructor, even for non-Latin1 names", () => {
    const value = contentDispositionHeaderValue("attachment", "COL-100_محمد.pdf");
    expect(() => new Headers({ "content-disposition": value })).not.toThrow();
    expect(value).toContain('filename="COL-100_____.pdf"');
    expect(value).toContain("filename*=UTF-8''COL-100_%D9%85%D8%AD%D9%85%D8%AF.pdf");
  });
  it("falls back to the default name when given an empty string", () => {
    expect(contentDispositionHeaderValue("inline", "")).toBe('inline; filename="document"');
  });
});
