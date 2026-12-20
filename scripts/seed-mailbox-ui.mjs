/** Idempotent, development-only inbox fixtures for the requested user. No provider calls or sends. */
import { createClient } from "@supabase/supabase-js";
import { createHash } from "node:crypto";
import MailComposer from "nodemailer/lib/mail-composer/index.js";
const TARGET = "abdullah.mughal.9777@gmail.com";
const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
if (!url || new URL(url).hostname !== "irxodftrflkopugaqeof.supabase.co")
  throw new Error("This seed is restricted to jadeedx-erp-dev.");
if (!process.env.SUPABASE_SERVICE_ROLE_KEY)
  throw new Error("A server service-role key is required.");
const db = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
function checked(result) {
  if (result.error) throw new Error(result.error.message);
  return result.data;
}
function uuid(key) {
  const hex = createHash("sha256").update(key).digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}
const esc = (s) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const user = checked(
  await db
    .from("AppUser")
    .select("id,name,email,tenantId")
    .eq("email", TARGET)
    .single(),
);
if (!user?.tenantId) throw new Error("Target user was not found in a company.");
const connectionKey = `demo:mailbox-ui:${user.id}`;
const existing = checked(
  await db
    .from("MailboxAccount")
    .select("id")
    .eq("tenantId", user.tenantId)
    .eq("connectionKey", connectionKey)
    .maybeSingle(),
);
const mailboxId = existing?.id ?? uuid(`${connectionKey}:${user.tenantId}`);
checked(
  await db
    .from("MailboxAccount")
    .upsert(
      {
        id: mailboxId,
        tenantId: user.tenantId,
        ownerId: user.id,
        visibility: "private",
        name: "Demo inbox",
        address: user.email,
        provider: "imap",
        connectionKey,
        canSend: false,
        encryptedCredentials: null,
        syncError: "",
        lastSyncAt: new Date().toISOString(),
        nextSyncAt: "9999-12-31T00:00:00Z",
      },
      { onConflict: "tenantId,connectionKey" },
    ),
);
const csv = {
  filename: "purchase-order-2048.csv",
  contentType: "text/csv",
  content:
    "Item,Quantity,Rate PKR\nOffice chairs,12,18500\nStanding desks,4,62000\n",
};
const cases = [
  [
    "Ayesha Khan",
    "ayesha@crescent.example.test",
    "Purchase order PO-2048 — revised quantities",
    "Hi Abdullah,\nPlease review the updated purchase order. We have increased the chair quantity to 12 and added four standing desks.\nCould you confirm availability and delivery by Thursday?\nThanks,\nAyesha",
    2,
    false,
    [csv],
  ],
  [
    "Hamza Ali",
    "hamza@northstar.example.test",
    "Payment confirmation for invoice INV-1086",
    "Hi Abdullah,\nOur finance team has processed the payment of PKR 285,000 for INV-1086. The remittance details are attached.\nPlease confirm receipt when convenient.\nRegards,\nHamza",
    2,
    false,
    [
      {
        filename: "remittance-INV-1086.txt",
        contentType: "text/plain",
        content:
          "DEMO REMITTANCE\nInvoice: INV-1086\nAmount: PKR 285,000\nReference: DEMO-TRANSFER-2381\nNo actual payment was made.\n",
      },
    ],
  ],
  [
    "Sara Ahmed",
    "sara@atlas.example.test",
    "Delivery schedule for the November order",
    "Hello Abdullah,\nThe first shipment is ready for dispatch. Would Monday morning work for your receiving team?\nWe can deliver between 9:00 and 11:00.\nBest,\nSara",
    1,
    true,
    [],
  ],
  [
    "Bilal Mahmood",
    "bilal@meridian.example.test",
    "Quotation request — warehouse supplies",
    "Dear Abdullah,\nPlease share a quotation for 200 storage bins and 25 shelving units, including sales tax and the expected lead time.\nOur delivery location is Lahore.\nKind regards,\nBilal",
    1,
    false,
    [],
  ],
  [
    "Hina Farooq",
    "hina@brightline.example.test",
    "November statement of account",
    "Hello Abdullah,\nPlease find our monthly statement attached. The closing balance is PKR 147,500.\nLet us know if you need copies of any invoices.\nThanks,\nHina",
    1,
    true,
    [
      {
        filename: "november-statement.csv",
        contentType: "text/csv",
        content:
          "Invoice,Amount PKR,Status\nINV-1042,97500,Paid\nINV-1068,147500,Outstanding\n",
      },
    ],
  ],
  [
    "Omar Raza",
    "omar@vertex.example.test",
    "Quick follow-up on the product samples",
    "Hi Abdullah,\nJust following up on the samples sent last week. Have you had a chance to review them?\nHappy to arrange a short call.\nOmar",
    1,
    false,
    [],
  ],
  [
    "Mariam Siddiqui",
    "mariam@oakwood.example.test",
    "Updated product catalogue and availability",
    "Hi Abdullah,\nThe updated catalogue is attached. The listed items are currently available for immediate dispatch.\nPrices are per unit and exclude sales tax.\nWarm regards,\nMariam",
    0,
    false,
    [
      {
        filename: "catalogue-november.csv",
        contentType: "text/csv",
        content:
          "SKU,Description,Sale rate PKR,Available\nST-101,Storage bin,1250,200\nSH-204,Shelving unit,28500,25\n",
      },
    ],
  ],
  [
    "Danish Iqbal",
    "danish@horizon.example.test",
    "Re: Meeting on Wednesday at 11:00",
    "Hi Abdullah,\nWednesday at 11:00 works well. I will bring the updated commercial proposal.\nSee you then,\nDanish",
    0,
    true,
    [],
  ],
  [
    "نور فاطمہ",
    "noor@meezan.example.test",
    "نومبر کے آرڈر کی تفصیلات",
    "السلام علیکم عبداللہ،\nنومبر کے آرڈر کی تفصیلات موصول ہو گئی ہیں۔ براہ کرم سامان کی دستیابی اور ترسیل کی متوقع تاریخ کی تصدیق کر دیں۔\nشکریہ،\nنور",
    0,
    false,
    [],
  ],
  [
    "Zain Malik",
    "zain@pioneer.example.test",
    "Tax invoice details — NTN and business address",
    "Dear Abdullah,\nOur team is preparing the final invoice. Please confirm that the company name, NTN, and delivery address match the purchase order.\nThank you,\nZain",
    0,
    true,
    [],
  ],
  [
    "Logistics Coordination Team — East Region",
    "dispatch@eastregion.example.test",
    "Delivery update: your order is out for delivery",
    "Hello Abdullah,\nYour order has been assigned to our delivery team and is expected before 5 PM.\nPlease ensure someone is available to receive the shipment.\nDispatch team",
    0,
    true,
    [],
  ],
  [
    "Fatima Shah",
    "fatima@evergreen.example.test",
    "A small correction to the billing contact",
    "Hi Abdullah,\nCould you update the billing contact on future invoices to accounts@evergreen.example.test?\nThe business name and delivery address remain the same.\nThanks,\nFatima",
    0,
    false,
    [],
  ],
  [
    "Usman Tariq",
    "usman@summit.example.test",
    "Revised commercial proposal for the annual office supplies procurement and phased delivery arrangement",
    "Dear Abdullah,\nFollowing our discussion, we would like a consolidated proposal covering the next twelve months.\nPlease include quarterly delivery milestones, payment terms, and the price validity period.\nBest regards,\nUsman",
    0,
    true,
    [],
  ],
  [
    "Nadia Hassan",
    "nadia@studio.example.test",
    "Brand assets for your review",
    "Hi Abdullah,\nHere is the final list of approved brand colours and typography.\nPlease let me know if the team needs another export.\nNadia",
    0,
    true,
    [
      {
        filename: "brand-colours.json",
        contentType: "application/json",
        content:
          '{"forest":"#174d38","lime":"#d9edbf","lavender":"#dcd2fb","note":"Fictional UI fixture"}',
      },
    ],
  ],
  [
    "Farhan Qureshi",
    "farhan@harbour.example.test",
    "Thank you for the quick turnaround",
    "Hi Abdullah,\nEverything arrived in good condition. Thank you for arranging the shipment on short notice.\nWe look forward to working with you again.\nFarhan",
    0,
    true,
    [],
  ],
  [
    "Rida Aslam",
    "rida@bloom.example.test",
    "Office closure notice — Friday",
    "Hello Abdullah,\nOur receiving office will be closed on Friday. Please arrange any deliveries for the following Monday.\nThank you,\nRida",
    0,
    true,
    [],
  ],
];
const now = Date.now();
const rows = [];
let files = 0;
for (let thread = 0; thread < cases.length; thread++) {
  const [name, address, subject, body, replies, isRead, attachments] =
    cases[thread];
  const root = `<demo-${mailboxId}-${thread}@salesandcollect.example.test>`;
  for (let message = 0; message <= replies; message++) {
    const outgoing = replies === 2 && message === 1;
    const last = message === replies;
    const text =
      message === 0
        ? body
        : outgoing
          ? "Hi,\nThank you for the update. I am reviewing the details and will confirm shortly.\nBest,\nAbdullah"
          : thread === 0
            ? "Hi Abdullah,\nWe have confirmed the revised quantities internally. Please proceed with the updated order and share the expected delivery date.\nThanks,\nAyesha"
            : thread === 1
              ? "Hi Abdullah,\nThe transfer reference is DEMO-TRANSFER-2381. Please let us know if you need any further details.\nThanks,\nHamza"
              : "Hi Abdullah,\nFollowing up with a quick confirmation. Please let me know if there is anything else you need from our side.\nThank you.";
    const content =
      text + "\n\nUI preview — fictional correspondence. No email was sent.";
    const date = new Date(
      now -
        thread * (thread < 6 ? 3700000 : 8 * 3600000) -
        (replies - message) * 180000,
    );
    const id = uuid(`${mailboxId}:message:${thread}:${message}`),
      rfc =
        message === 0
          ? root
          : `<demo-${mailboxId}-${thread}-${message}@salesandcollect.example.test>`;
    const actualAttachments = last ? attachments : [];
    const html = `<div dir="auto"><p>${content
      .split("\n\n")
      .map((p) => esc(p).replaceAll("\n", "<br>"))
      .join(
        "</p><p>",
      )}</p>${thread === 0 && last ? "<table><tr><th>Item</th><th>Qty</th><th>Rate (PKR)</th></tr><tr><td>Office chairs</td><td>12</td><td>18,500</td></tr><tr><td>Standing desks</td><td>4</td><td>62,000</td></tr></table>" : ""}</div>`;
    const fromName = outgoing ? user.name : name,
      fromEmail = outgoing ? user.email : address,
      to = outgoing ? address : user.email;
    const mime = await new MailComposer({
      from: { name: fromName, address: fromEmail },
      to,
      subject: message ? `Re: ${subject}` : subject,
      date,
      messageId: rfc,
      ...(message ? { inReplyTo: root, references: [root] } : {}),
      text: content,
      html,
      attachments: actualAttachments.map((a) => ({
        ...a,
        content: Buffer.from(a.content),
      })),
    })
      .compile()
      .build();
    checked(
      await db.storage
        .from("mailbox-files")
        .upload(`${mailboxId}/demo/${id}.eml`, mime, {
          contentType: "message/rfc822",
          upsert: true,
        }),
    );
    files++;
    rows.push({
      id,
      mailboxId,
      providerId: `demo:${thread}:${message}`,
      threadId: `demo-thread-${thread}`,
      folder: outgoing ? "sent" : "inbox",
      subject: message ? `Re: ${subject}` : subject,
      fromName,
      fromEmail,
      toEmails: [to],
      ccEmails: thread === 3 ? ["procurement@meridian.example.test"] : [],
      snippet: content.replace(/\s+/g, " ").slice(0, 180),
      text: content,
      html,
      receivedAt: date.toISOString(),
      read: !last || isRead,
      starred: false,
      attachments: actualAttachments.map((a, i) => ({
        id: String(i),
        filename: a.filename,
        contentType: a.contentType,
        size: Buffer.byteLength(a.content),
      })),
      headers: `From: ${fromName} <${fromEmail}>\r\nTo: ${to}\r\nSubject: ${subject}\r\nMessage-ID: ${rfc}\r\nX-JadeedX-Demo: mailbox-ui`,
      inReplyTo: message ? root : "",
      rfcMessageId: rfc,
      assignedTo: null,
    });
  }
}
checked(
  await db
    .from("MailboxContent")
    .upsert(rows, { onConflict: "mailboxId,providerId" }),
);
const stored = checked(
  await db
    .from("MailboxContent")
    .select("id,threadId,folder,read,attachments")
    .eq("mailboxId", mailboxId),
);
console.log(
  JSON.stringify(
    {
      project: "jadeedx-erp-dev",
      user: TARGET,
      mailboxId,
      messages: stored.length,
      conversations: new Set(stored.map((m) => m.threadId)).size,
      unread: stored.filter((m) => m.folder === "inbox" && !m.read).length,
      withAttachments: stored.filter((m) => m.attachments.length).length,
      downloadableOriginals: files,
      canSend: false,
      visibility: "owner-only",
    },
    null,
    2,
  ),
);
