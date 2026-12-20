import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import LoginLoading from "@/app/(auth)/login/loading";
import { LoginPageSkeleton } from "./login-page-skeleton";

describe("LoginPageSkeleton", () => {
  it("renders accessible status semantics without the full-page fallback or interactive controls", () => {
    const html = renderToString(createElement(LoginLoading));
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('aria-label="Loading sign in"');
    expect(html).toContain("sr-only");
    expect(html).toContain("data-login-page-skeleton");
    expect(html).not.toContain("data-loading-fallback");
    expect(html).not.toContain("Amekit Sales and Collect");
    expect(html).not.toContain("<button");
    expect(html).not.toContain("<input");
    expect(html).not.toContain("<a ");
  });

  it("matches desktop and mobile login layout classes and shimmer bone tokens", () => {
    const html = renderToString(createElement(LoginPageSkeleton));
    for (const token of [
      "erp-ld-bone",
      "erp-ld-bone-ink",
      "erp-ld-bone-light",
      "rounded-full!",
      "auth-page",
      "auth-brand-panel",
      "auth-brand-bg",
      "auth-brand-header",
      "auth-wordmark",
      "auth-lang-pill",
      "auth-mobile-action",
      "auth-marketing-copy",
      "auth-brand-title",
      "auth-stage",
      "auth-invoice-card",
      "auth-invoice-table",
      "auth-sales-card",
      "auth-wa-card",
      "auth-marketing-facts",
      "auth-scroll-column",
      "auth-top-bar",
      "auth-main",
      "auth-form",
      "auth-method-tabs",
      "auth-form-fields",
      "auth-float-field",
      "auth-submit",
      "auth-submit-arrow",
      "auth-divider",
      "auth-secondary-btn",
      "auth-protected",
      "auth-page-footer",
      "auth-footer-start",
      "auth-footer-operator",
    ]) {
      expect(html).toContain(token);
    }
  });

  it("respects a custom label prop", () => {
    const html = renderToString(createElement(LoginPageSkeleton, { label: "Loading sign-in screen" }));
    expect(html).toContain('aria-label="Loading sign-in screen"');
    expect(html).toContain(">Loading sign-in screen</span>");
  });
});
