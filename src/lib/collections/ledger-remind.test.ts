import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { sendActionLabel } from "@/components/document-send/send-channel";
import { canRemindOnWhatsApp, recurringBillingOutstanding, whatsAppRemindHref } from "./ledger-remind";

function source(path: string) {
  return readFileSync(join(process.cwd(), path), "utf8");
}

const open = {
  outstanding: 1500,
  contactPhone: "03001234567",
  invoiceCount: 1,
  doNotMessage: false,
};

describe("Pending Cash List reminder link", () => {
  it("sums only the recurring outstanding on the loaded ledger rows", () => {
    expect(recurringBillingOutstanding([
      { source: "manual", outstanding: 100 },
      { source: "recurring", outstanding: 40 },
      { source: "csv", recurringPlanId: "plan-1", outstanding: 2.5 },
      { outstanding: 9 },
    ])).toBe(42.5);
  });

  it("reminds only with permission, a balance, a valid phone, and a final invoice", () => {
    expect(canRemindOnWhatsApp(open, true)).toBe(true);
    expect(canRemindOnWhatsApp(open, false)).toBe(false);
    expect(canRemindOnWhatsApp({ ...open, invoiceCount: 0 }, true)).toBe(false);
    expect(canRemindOnWhatsApp({ ...open, contactPhone: "" }, true)).toBe(false);
    expect(canRemindOnWhatsApp({ ...open, contactPhone: "0211111111" }, true)).toBe(false);
    expect(canRemindOnWhatsApp({ ...open, outstanding: 0 }, true)).toBe(false);
    expect(canRemindOnWhatsApp({ ...open, doNotMessage: true }, true)).toBe(false);
  });

  it("opens To remind or Monthly with the receivable selected", () => {
    expect(whatsAppRemindHref("rcv-1", "once")).toBe("/collections/whatsapp?remind=rcv-1");
    expect(whatsAppRemindHref("rcv-2", "monthly")).toBe("/collections/whatsapp?remind=rcv-2");
  });

  it("shows a Monthly badge, the monthly bridge, and an email-only send", () => {
    const list = source("src/components/collections/receivable-list-view.tsx");
    expect(list).toContain(">Monthly</span>");
    expect(list).toContain('href="/collections/recurring?tab=invoices"');
    expect(list).toContain("Includes Rs");
    const actions = source("src/components/collections/receivable-row-actions.tsx");
    expect(actions).toContain("Send by WhatsApp");
    expect(actions).toContain('label: "Send"');
    const dialog = source("src/components/collections/send-invoice-dialog.tsx");
    expect(dialog).toContain("channelsOf(mode)");
    expect(dialog).toContain("ensureReceivableInvoices");
    expect(sendActionLabel("email", 1)).toBe("Send invoice by email");
  });
});
