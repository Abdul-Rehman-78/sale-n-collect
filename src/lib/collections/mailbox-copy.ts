import "server-only";
import { randomUUID } from "node:crypto";
import MailComposer from "nodemailer/lib/mail-composer";
import { db } from "@/lib/db";
import { check, mailboxDb } from "@/lib/mailbox/server";
import { storeSentCopy } from "@/lib/mailbox/providers";
import {
  COLLECTIONS_BILLING_KEY_PREFIX,
  type MailboxAccount,
} from "@/lib/mailbox/types";

const BILLING_MAILBOX_NAME = "Collections billing";
const ACCOUNT_COLUMNS =
  "id,tenantId,name,address,provider,visibility,ownerId,connectionKey,lastSyncAt,syncError,historyDays,canSend";

/**
 * The company's shared "Collections billing" mailbox. It has no provider connection, so the
 * sync skips it; its messages are copies of billing emails the company sent.
 */
export async function ensureCollectionsBillingMailbox(tenantId: string): Promise<MailboxAccount> {
  const connectionKey = `${COLLECTIONS_BILLING_KEY_PREFIX}${tenantId}`;
  const find = () =>
    mailboxDb()
      .from("MailboxAccount")
      .select(ACCOUNT_COLUMNS)
      .eq("tenantId", tenantId)
      .eq("connectionKey", connectionKey)
      .maybeSingle();

  const existing = await find();
  check(existing.error);
  if (existing.data) return existing.data as MailboxAccount;

  const created = await mailboxDb()
    .from("MailboxAccount")
    .upsert(
      {
        id: randomUUID(),
        tenantId,
        name: BILLING_MAILBOX_NAME,
        address: "",
        provider: "imap",
        visibility: "shared",
        ownerId: "system",
        connectionKey,
        canSend: false,
        encryptedCredentials: null,
        syncError: "",
        historyDays: 90,
        nextSyncAt: "9999-12-31T00:00:00Z",
      },
      { onConflict: "tenantId,connectionKey", ignoreDuplicates: true },
    );
  check(created.error);

  const row = await find();
  check(row.error);
  if (!row.data) throw new Error("Collections billing mailbox could not be created.");
  // First creation: copy the billing emails that were sent before the mailbox existed.
  await backfillBillingCopies(tenantId, row.data as MailboxAccount);
  return row.data as MailboxAccount;
}

export type BillingSentCopy = {
  tenantId: string;
  emailBillingMessageId: string;
  receivableId: string;
  to: string[];
  cc: string[];
  subject: string;
  text: string;
  html: string;
  sentAt: string;
  fromName: string | null;
  fromEmail: string;
  rfcMessageId: string;
  attachments: { filename: string; content: Buffer; contentType: string }[];
};

/** Stores a copy of a billing email the company just sent. Idempotent per billing message. */
export async function recordBillingSentCopy(input: BillingSentCopy): Promise<void> {
  const account = await ensureCollectionsBillingMailbox(input.tenantId);
  const raw = await buildMessage({
    from: input.fromEmail ? { name: input.fromName ?? "", address: input.fromEmail } : undefined,
    to: input.to,
    cc: input.cc,
    subject: input.subject,
    text: input.text,
    html: input.html,
    date: new Date(input.sentAt),
    messageId: input.rfcMessageId || undefined,
    attachments: input.attachments,
  });
  await storeSentCopy(account, raw, `billing:${input.emailBillingMessageId}`, `billing:${input.receivableId}`);
}

/**
 * Past billing sends have no stored body (the billing log keeps only the details), so their
 * copies carry the subject, recipients, date and invoice details.
 */
async function backfillBillingCopies(tenantId: string, account: MailboxAccount): Promise<void> {
  const rows = await db.emailBillingMessage.findMany({
    where: { tenantId, status: "sent" },
  });
  for (const row of rows) {
    try {
      const text = [
        "This billing email was sent before its copy was kept in the mailbox.",
        "Only its details are available.",
        "",
        `Invoice: ${row.invoiceNo || "-"}`,
        `Party: ${row.partyName || "-"}`,
        `Balance: PKR ${Number(row.balanceAmount ?? 0).toLocaleString("en-US")}`,
      ].join("\n");
      const raw = await buildMessage({
        to: splitList(row.email),
        cc: splitList(row.cc),
        subject: row.subject || "Collections billing email",
        text,
        html: "",
        date: new Date(row.sentAt ?? row.createdAt),
        attachments: [],
      });
      await storeSentCopy(
        account,
        raw,
        `billing:${row.id}`,
        `billing:${row.receivableId ?? row.id}`,
      );
    } catch (err) {
      // One bad row must not stop the rest; the copy can be created later by a retry.
      console.error("[collections] billing copy backfill skipped a message", row.id, err);
    }
  }
}

type BuildInput = {
  from?: { name: string; address: string };
  to: string[];
  cc: string[];
  subject: string;
  text: string;
  html: string;
  date: Date;
  messageId?: string;
  attachments: { filename: string; content: Buffer; contentType: string }[];
};

async function buildMessage(input: BuildInput): Promise<Buffer> {
  const composer = new MailComposer({
    from: input.from,
    to: input.to.length ? input.to : undefined,
    cc: input.cc.length ? input.cc : undefined,
    subject: input.subject,
    text: input.text,
    html: input.html || undefined,
    date: input.date,
    messageId: input.messageId,
    attachments: input.attachments.map((a) => ({
      filename: a.filename,
      content: a.content,
      contentType: a.contentType,
    })),
  });
  return composer.compile().build();
}

function splitList(value: string | null | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);
}
