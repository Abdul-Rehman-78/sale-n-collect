import { describe, expect, it } from "vitest";
import { buildLakeCityBillEmailHtml, LAKE_CITY_BILL_LOGO_CID } from "@/lib/document-email/lake-city-bill-shell";

describe("buildLakeCityBillEmailHtml", () => {
  const html = buildLakeCityBillEmailHtml({
    bodyText: "Dear Concern,\n\nBill for Nov 2026.\nCustomer Name: ____\n\nRegards,\nBilling section",
    logoSrc: `cid:${LAKE_CITY_BILL_LOGO_CID}`,
    preheader: "Electricity bill",
  });

  it("puts the inline logo on top", () => {
    expect(html).toContain(`<img src="cid:${LAKE_CITY_BILL_LOGO_CID}"`);
    expect(html).toContain('alt="Lake City"');
    expect(html.indexOf("<img")).toBeLessThan(html.indexOf("Dear Concern"));
  });

  it("turns blank lines into paragraphs and single line breaks into <br>", () => {
    expect(html).toContain("<p");
    expect(html).toContain("Bill for Nov 2026.<br />Customer Name: ____");
  });

  it("escapes the message", () => {
    const out = buildLakeCityBillEmailHtml({ bodyText: "<script>alert(1)</script> & co", logoSrc: "cid:x" });
    expect(out).not.toContain("<script>");
    expect(out).toContain("&lt;script&gt;");
    expect(out).toContain("&amp; co");
  });

  it("carries the hidden preheader only when given", () => {
    expect(html).toContain("display:none");
    expect(buildLakeCityBillEmailHtml({ bodyText: "x", logoSrc: "cid:x" })).not.toContain("display:none");
  });
});
