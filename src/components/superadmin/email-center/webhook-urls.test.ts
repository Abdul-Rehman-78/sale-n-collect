import { describe, expect, it } from "vitest";
import { companyInboundWebhookUrl, companySendEventsUrl, platformSendEventsUrl } from "./webhook-urls";

describe("send-events webhook URLs", () => {
  it("builds the company URL from the app origin and tenant id", () => {
    expect(companySendEventsUrl("https://erp.salesandcollect.com", "tenant_abc")).toBe(
      "https://erp.salesandcollect.com/api/webhooks/resend-send/tenant_abc",
    );
  });

  it("builds the platform URL from the app origin", () => {
    expect(platformSendEventsUrl("https://erp.salesandcollect.com")).toBe(
      "https://erp.salesandcollect.com/api/webhooks/resend-send/platform",
    );
  });

  it("drops trailing slashes from the origin and never uses a localhost default", () => {
    expect(companySendEventsUrl("https://erp.salesandcollect.com///", "t1")).toBe(
      "https://erp.salesandcollect.com/api/webhooks/resend-send/t1",
    );
    expect(platformSendEventsUrl(" https://erp.salesandcollect.com/ ")).not.toContain("localhost");
  });

  it("encodes the tenant id as a single path segment", () => {
    expect(companySendEventsUrl("https://x.test", "a/b c")).toBe(
      "https://x.test/api/webhooks/resend-send/a%2Fb%20c",
    );
  });
});

describe("inbound receiving URL", () => {
  it("builds the company receiving endpoint, separate from the send-events URL", () => {
    expect(companyInboundWebhookUrl("https://erp.salesandcollect.com", "t1")).toBe(
      "https://erp.salesandcollect.com/api/webhooks/resend-inbound/t1",
    );
  });
});
