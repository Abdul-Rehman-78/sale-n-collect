import { describe, expect, it } from "vitest";
import { resolveBankStatementTab } from "@/lib/bank-statement/tabs";

describe("resolveBankStatementTab", () => {
  it("keeps the dashboard and statements tabs", () => {
    expect(resolveBankStatementTab("dashboard")).toBe("dashboard");
    expect(resolveBankStatementTab("statements")).toBe("statements");
  });

  it("sends the old upload tab links to the merged statements page", () => {
    expect(resolveBankStatementTab("upload")).toBe("statements");
  });

  it("falls back to the dashboard for missing or unknown tabs", () => {
    expect(resolveBankStatementTab(null)).toBe("dashboard");
    expect(resolveBankStatementTab(undefined)).toBe("dashboard");
    expect(resolveBankStatementTab("")).toBe("dashboard");
    expect(resolveBankStatementTab("bogus")).toBe("dashboard");
  });
});
