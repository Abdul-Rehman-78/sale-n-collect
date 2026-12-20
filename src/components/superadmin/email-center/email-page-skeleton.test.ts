import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { EmailPageSkeleton } from "./email-page-skeleton";

describe("EmailPageSkeleton", () => {
  it("renders a status skeleton without the full-page loader for every tab", () => {
    for (const tab of ["platform", "organizations", "templates", "requests"] as const) {
      const html = renderToString(createElement(EmailPageSkeleton, { tab }));
      expect(html).toContain('role="status"');
      expect(html).toContain('aria-busy="true"');
      expect(html).not.toContain("data-loading-fallback");
      expect(html).not.toContain("Amekit Sales and Collect");
    }
  });

  it("uses the organization detail skeleton when an organization is selected", () => {
    const list = renderToString(createElement(EmailPageSkeleton, { tab: "organizations" }));
    const detail = renderToString(createElement(EmailPageSkeleton, { tab: "organizations", orgSelected: true }));
    expect(detail).not.toBe(list);
    expect(detail).toContain("size-10");
  });
});
