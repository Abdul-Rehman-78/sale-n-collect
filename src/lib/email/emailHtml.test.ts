import { describe, expect, it } from "vitest";
import { EMAIL_COLORS, renderOtpDigits, renderPrimaryPillButton } from "./emailHtml";
import { wrapEmailHtml } from "./layout";

describe("email HTML shell", () => {
  const html = wrapEmailHtml({
    variant: "standard",
    eyebrow: "Team invitation",
    headline: "Join Acme",
    bodyHtml: renderPrimaryPillButton({ href: "https://erp.example.com/a", label: "Accept invitation" }),
  });

  it("uses ERP tokens and not the old green button color", () => {
    expect(html).toContain(EMAIL_COLORS.forest);
    expect(html).toContain(EMAIL_COLORS.lime);
    expect(html).toContain(EMAIL_COLORS.page);
    expect(html).not.toContain("#1a5c3a");
  });

  it("keeps the dark-mode color locks", () => {
    expect(html).toContain("prefers-color-scheme: dark");
    expect(html).toContain("color-scheme: light only");
  });

  it("renders the eyebrow, headline, and pill button", () => {
    expect(html).toContain("Team invitation");
    expect(html).toContain("Join Acme");
    expect(html).toContain("Accept invitation");
    expect(html).toContain("https://erp.example.com/a");
  });

  it("escapes html in the headline", () => {
    const escaped = wrapEmailHtml({
      variant: "simple",
      headline: "<script>x</script>",
      bodyHtml: "",
    });
    expect(escaped).not.toContain("<script>x</script>");
    expect(escaped).toContain("&lt;script&gt;");
  });

  it("renders one cell per OTP digit", () => {
    const otp = renderOtpDigits("123456");
    expect((otp.match(/>\d</g) ?? []).length).toBe(6);
  });
});
