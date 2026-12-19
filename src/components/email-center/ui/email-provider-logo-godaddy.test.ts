import { describe, expect, it } from "vitest";
import { providerLogoFor, vendorForMailboxHost } from "./email-provider-logo";

describe("GoDaddy host mapping", () => {
  it("maps GoDaddy's IMAP and SMTP hosts to the GoDaddy vendor", () => {
    expect(vendorForMailboxHost("imap.secureserver.net")).toBe("godaddy");
    expect(vendorForMailboxHost("smtpout.secureserver.net")).toBe("godaddy");
  });

  it("gives a GoDaddy IMAP row the GoDaddy logo instead of the IMAP monogram", () => {
    const logo = providerLogoFor("imap", "imap.secureserver.net");
    expect(logo.kind).toBe("logo");
    if (logo.kind === "logo") expect(logo.src).toBe("/email-providers/godaddy.svg");
  });
});
