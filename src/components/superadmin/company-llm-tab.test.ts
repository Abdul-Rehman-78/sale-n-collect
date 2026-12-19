import { describe, expect, it } from "vitest";
import { parseCompanyAiSection } from "./company-llm-tab";

describe("parseCompanyAiSection", () => {
  it("defaults to providers when section is missing or unknown", () => {
    expect(parseCompanyAiSection(null)).toBe("providers");
    expect(parseCompanyAiSection(undefined)).toBe("providers");
    expect(parseCompanyAiSection("")).toBe("providers");
    expect(parseCompanyAiSection("providers")).toBe("providers");
    expect(parseCompanyAiSection("other")).toBe("providers");
  });

  it("parses assistant case-insensitively", () => {
    expect(parseCompanyAiSection("assistant")).toBe("assistant");
    expect(parseCompanyAiSection("  ASSISTANT ")).toBe("assistant");
  });
});
