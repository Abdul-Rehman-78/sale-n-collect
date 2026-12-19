import { describe, expect, it } from "vitest";
import { providerLogoFor, vendorForMailboxHost } from "./email-provider-logo";

describe("vendorForMailboxHost", () => {
  it("recognises the salesflow vendors from the host name", () => {
    expect(vendorForMailboxHost("smtp.hostinger.com")).toBe("hostinger");
    expect(vendorForMailboxHost("imap.secureserver.net")).toBe("godaddy");
    expect(vendorForMailboxHost("smtp.gmail.com")).toBe("gmail");
    expect(vendorForMailboxHost("smtp.office365.com")).toBe("outlook");
    expect(vendorForMailboxHost("mail.godaddy.com")).toBe("godaddy");
  });

  it("returns null for an unknown or empty host", () => {
    expect(vendorForMailboxHost("")).toBeNull();
    expect(vendorForMailboxHost(null)).toBeNull();
    expect(vendorForMailboxHost("mail.example.com")).toBeNull();
  });
});

describe("providerLogoFor", () => {
  it("uses the framed Resend logo", () => {
    expect(providerLogoFor("resend")).toEqual({
      kind: "logo",
      src: "/email-providers/resend.svg",
      alt: "Resend",
      framed: true,
    });
  });

  it("uses the Gmail and Outlook logos", () => {
    expect(providerLogoFor("gmail")).toMatchObject({ kind: "logo", src: "/email-providers/gmail.svg" });
    expect(providerLogoFor("outlook")).toMatchObject({ kind: "logo", src: "/email-providers/outlook.svg" });
  });

  it("picks a vendor logo for a generic SMTP or custom mailbox from its host", () => {
    expect(providerLogoFor("smtp", "smtp.hostinger.com")).toMatchObject({ kind: "logo", alt: "Hostinger" });
    expect(providerLogoFor("custom", "smtp.office365.com")).toMatchObject({ kind: "logo", alt: "Outlook" });
    expect(providerLogoFor("smtp")).toMatchObject({ kind: "icon" });
  });

  it("shows a mail icon in a white circle for SMTP when no vendor matches", () => {
    expect(providerLogoFor("smtp", "mail.example.com")).toEqual({
      kind: "icon",
      surface: "bg-card text-foreground",
    });
    expect(providerLogoFor("platform")).toMatchObject({ kind: "logo", src: "/branding/jadeedx-erp-logo.svg" });
  });
});
