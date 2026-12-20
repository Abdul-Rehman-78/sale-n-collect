import { describe, it, expect } from "vitest";
import {
  canAccessMailbox,
  mailboxContact,
  parseRecipients,
  matchesMailboxSearch,
  type MailboxAccount,
  type MailboxMessage,
} from "./types";
const privateAccount = {
  tenantId: "company",
  ownerId: "owner",
  visibility: "private",
} as MailboxAccount;
const mail = {
  subject: "Invoice 100",
  fromName: "Customer",
  fromEmail: "buyer@example.com",
  toEmails: ["sales@example.com"],
  text: "Payment attached",
  read: false,
  starred: true,
  receivedAt: "2026-11-08T10:00:00Z",
  attachments: [{ id: "1" }],
} as MailboxMessage;
describe("mailbox boundaries", () => {
  it("keeps personal mail private even from privileged roles and membership grants", () => {
    for (const role of ["admin", "superadmin", "staff"])
      expect(
        canAccessMailbox(
          { tenantId: "company", userId: "other", role },
          privateAccount,
          ["other"],
        ),
      ).toBe(false);
  });
  it("allows only the owner within the correct tenant", () => {
    expect(
      canAccessMailbox(
        { tenantId: "company", userId: "owner", role: "staff" },
        privateAccount,
        [],
      ),
    ).toBe(true);
    expect(
      canAccessMailbox(
        { tenantId: "another", userId: "owner", role: "superadmin" },
        privateAccount,
        [],
      ),
    ).toBe(false);
  });
  it("requires membership for staff in a shared account", () => {
    const account = { ...privateAccount, visibility: "shared" as const };
    expect(
      canAccessMailbox(
        { tenantId: "company", userId: "staff", role: "staff" },
        account,
        [],
      ),
    ).toBe(false);
    expect(
      canAccessMailbox(
        { tenantId: "company", userId: "staff", role: "staff" },
        account,
        ["staff"],
      ),
    ).toBe(true);
  });
});
describe("mailbox search and recipients", () => {
  it("deduplicates pasted recipient addresses case insensitively", () =>
    expect(
      parseRecipients(" A@example.com; a@example.com, b@example.com\n"),
    ).toEqual(["a@example.com", "b@example.com"]));
  it("combines search operators rather than accepting any single match", () => {
    expect(
      matchesMailboxSearch(
        mail,
        "from:buyer has:attachment is:unread after:2026-11-01",
      ),
    ).toBe(true);
    expect(matchesMailboxSearch(mail, "from:other has:attachment")).toBe(false);
  });
  it("handles quoted subjects and invalid date filters", () => {
    expect(matchesMailboxSearch(mail, 'subject:"Invoice 100"')).toBe(true);
    expect(matchesMailboxSearch(mail, "after:invalid")).toBe(false);
  });
});

describe("mailboxContact", () => {
  it("shows the sender for inbound mail", () => {
    expect(
      mailboxContact({ ...mail, folder: "inbox" } as MailboxMessage),
    ).toEqual({
      name: "Customer",
      email: "buyer@example.com",
    });
  });

  it("shows the recipient for sent copies instead of the company sender", () => {
    const sent = {
      ...mail,
      folder: "sent",
      fromName: "Amekit Sales and Collect",
      fromEmail: "hi@moizdev.tech",
      toEmails: ["venus210897@gmail.com"],
    } as MailboxMessage;
    expect(mailboxContact(sent)).toEqual({
      name: "",
      email: "venus210897@gmail.com",
    });
  });

  it("falls back to the sender when a sent copy has no recipient", () => {
    const sent = {
      ...mail,
      folder: "sent",
      fromName: "Amekit Sales and Collect",
      fromEmail: "hi@moizdev.tech",
      toEmails: [],
    } as MailboxMessage;
    expect(mailboxContact(sent)).toEqual({
      name: "Amekit Sales and Collect",
      email: "hi@moizdev.tech",
    });
  });
});
