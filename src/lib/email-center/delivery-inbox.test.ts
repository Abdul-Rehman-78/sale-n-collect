import { describe, expect, it } from "vitest";
import { codeInboxFor, isPlatformRouteKey } from "./delivery-inbox";

const base = { deliveryInboxEmail: "", outboundIdentityEmail: "" };

describe("codeInboxFor", () => {
  it("mails a platform route to its From address, not a typed inbox", () => {
    expect(
      codeInboxFor({ ...base, connectionKey: "platform_resend_send", outboundIdentityEmail: "support@erp.salesandcollect.com", deliveryInboxEmail: "old@example.com" }),
    ).toBe("support@erp.salesandcollect.com");
  });

  it("falls back to the saved inbox when a platform route has no From address", () => {
    expect(codeInboxFor({ ...base, connectionKey: "platform_smtp_send", deliveryInboxEmail: " ops@erp.salesandcollect.com " })).toBe("ops@erp.salesandcollect.com");
  });

  it("keeps the saved inbox for company routes", () => {
    expect(
      codeInboxFor({ connectionKey: "resend_send", deliveryInboxEmail: "owner@acme.pk", outboundIdentityEmail: "sales@acme.pk" }),
    ).toBe("owner@acme.pk");
  });

  it("recognises only the platform send and receiving keys", () => {
    expect(isPlatformRouteKey("platform_resend_send")).toBe(true);
    expect(isPlatformRouteKey("resend_send")).toBe(false);
  });
});
