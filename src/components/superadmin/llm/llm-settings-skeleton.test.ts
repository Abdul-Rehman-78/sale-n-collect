import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import SuperadminAiProvidersLoading from "@/app/(platform)/superadmin/settings/ai/loading";
import { LlmSettingsSkeleton } from "./llm-settings-skeleton";

describe("LlmSettingsSkeleton", () => {
  it("renders accessible status semantics without the full-page fallback on route loading", () => {
    const html = renderToString(createElement(SuperadminAiProvidersLoading));
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('aria-label="Loading AI provider settings"');
    expect(html).toContain("sr-only");
    expect(html).toContain("data-llm-settings-skeleton");
    expect(html).not.toContain("data-loading-fallback");
    expect(html).not.toContain("Amekit Sales and Collect");
  });

  it("matches the AI providers overview layout and surface tokens", () => {
    const html = renderToString(createElement(LlmSettingsSkeleton));
    expect(html).toContain("erp-ld-bone");
    expect(html).toContain("erp-ld-bone-ink");
    expect(html).toContain("erp-ld-bone-light");
    expect(html).toContain("bg-[var(--color-lime)]");
    expect(html).toContain("bg-[var(--color-forest)]");
    expect(html).toContain("rounded-full!");
    expect(html).toContain("rounded-xl!");
    expect(html).toContain("xl:grid-cols-4");
    expect(html).toContain("xl:flex-row");
    expect(html).toContain("xl:grid-cols-3");
  });

  it("renders distinct layouts for providers and routing tabs", () => {
    const overview = renderToString(createElement(LlmSettingsSkeleton, { tab: "overview" }));
    const providers = renderToString(createElement(LlmSettingsSkeleton, { tab: "providers" }));
    const routing = renderToString(createElement(LlmSettingsSkeleton, { tab: "routing" }));

    expect(providers).not.toBe(overview);
    expect(providers).toContain("lg:w-72");
    expect(routing).not.toBe(overview);
    expect(routing).not.toBe(providers);
    expect(routing).toContain("space-y-4");
  });

  it("renders inline header controls for company variant and respects custom label", () => {
    const companyHtml = renderToString(
      createElement(LlmSettingsSkeleton, {
        variant: "company",
        label: "Loading company AI providers",
      }),
    );
    expect(companyHtml).toContain('aria-label="Loading company AI providers"');
    expect(companyHtml).toContain(">Loading company AI providers</span>");
    expect(companyHtml).toContain("w-[132px]");
    expect(companyHtml).toContain("bg-foreground");
  });
});
