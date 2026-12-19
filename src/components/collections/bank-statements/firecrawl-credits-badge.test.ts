import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FirecrawlCreditsBadge } from "@/components/collections/bank-statements/firecrawl-credits-badge";
import type { FirecrawlCredits } from "@/lib/bank-statement/firecrawl";

// 15 Nov 2026 12:00 in Pakistan time.
const NOW = new Date("2026-11-15T07:00:00Z");

const render = (credits: FirecrawlCredits | null) =>
  renderToStaticMarkup(createElement(FirecrawlCreditsBadge, { credits }));

describe("FirecrawlCreditsBadge", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("renders nothing when credits are unknown", () => {
    expect(render(null)).toBe("");
  });

  it("shows pages left with thousands separators", () => {
    const html = render({ remaining: 12450, planCredits: 500000, resetAt: "2026-11-20T00:00:00Z" });
    expect(html).toContain("Pages left");
    expect(html).toContain("12,450");
  });

  it("shows days left and the reset date in Pakistan time", () => {
    const html = render({ remaining: 980, planCredits: null, resetAt: "2026-11-20T00:00:00Z" });
    expect(html).toContain("Days left");
    expect(html).toContain(">5 days<");
    expect(html).toContain("Reset date");
    expect(html).toContain("20 Nov 2026");
  });

  it("uses the singular for one day left", () => {
    const html = render({ remaining: 10, planCredits: null, resetAt: "2026-11-16T00:00:00Z" });
    expect(html).toContain(">1 day<");
  });

  it("shows unavailable when the reset date is missing", () => {
    const html = render({ remaining: 10, planCredits: null, resetAt: null });
    expect(html).toContain("Unavailable");
    expect(html).not.toContain(" days<");
  });

  it("never names the provider on the page", () => {
    const html = render({ remaining: 980, planCredits: null, resetAt: "2026-11-20T00:00:00Z" });
    expect(html.toLowerCase()).not.toContain("firecrawl");
  });
});
