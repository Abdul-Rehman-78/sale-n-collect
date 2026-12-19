import { describe, expect, it } from "vitest";
import { sanitizeToolArgs } from "@/lib/llm/insights/insights-assistant-tool-args";

describe("sanitizeToolArgs", () => {
  it("normalises a valid document number", () => {
    expect(sanitizeToolArgs("get_document_detail", { number: " si-0154 " })).toEqual({ number: "SI-0154" });
  });

  it("drops document numbers that do not match the expected shape", () => {
    expect(sanitizeToolArgs("get_document_detail", { number: "DROP TABLE" })).toBeUndefined();
    expect(sanitizeToolArgs("get_document_detail", { number: "XX-1" })).toBeUndefined();
    expect(sanitizeToolArgs("get_document_detail", { number: 154 })).toBeUndefined();
  });

  it("keeps valid search filters and drops invalid ones field by field", () => {
    expect(
      sanitizeToolArgs("search_documents", {
        fbrStatus: "FAILED",
        status: "bogus",
        limit: "20",
        number: "PI-0010",
      })
    ).toEqual({ fbrStatus: "failed", limit: 20, number: "PI-0010" });
  });

  it("rejects out-of-range list limits", () => {
    expect(sanitizeToolArgs("search_documents", { limit: 500 })).toBeUndefined();
    expect(sanitizeToolArgs("search_documents", { limit: 0 })).toBeUndefined();
  });

  it("drops every argument for tools that declare no arguments", () => {
    expect(sanitizeToolArgs("get_sales_summary", { anything: 1 })).toBeUndefined();
  });

  it("ignores non-object args", () => {
    expect(sanitizeToolArgs("search_documents", "failed")).toBeUndefined();
    expect(sanitizeToolArgs("search_documents", ["failed"])).toBeUndefined();
    expect(sanitizeToolArgs("search_documents", undefined)).toBeUndefined();
  });
});
