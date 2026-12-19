import { describe, expect, it } from "vitest";
import { extractKnowledgeText, validateKnowledgeUpload } from "./knowledge-extract";

describe("company knowledge file extraction", () => {
  it("accepts supported file types within the 25 MB limit", () => {
    expect(validateKnowledgeUpload("catalog.MD", "text/markdown", 20)).toMatchObject({ extension: ".md", filename: "catalog.MD" });
    expect(() => validateKnowledgeUpload("legacy.doc", "application/msword", 20)).toThrow("Save this document as .docx");
    expect(() => validateKnowledgeUpload("too-large.txt", "text/plain", 26 * 1024 * 1024)).toThrow("25 MB");
  });

  it("extracts, normalizes, and bounds plain text", async () => {
    const text = await extractKnowledgeText("info.txt", "text/plain", new TextEncoder().encode("A\r\n\r\n\r\nCompany   policy"));
    expect(text).toBe("A\n\nCompany policy");
    await expect(extractKnowledgeText("empty.pdf", "application/pdf", new Uint8Array())).rejects.toThrow();
    await expect(extractKnowledgeText("empty.txt", "text/plain", new Uint8Array())).rejects.toThrow("No readable text");
  });
});
