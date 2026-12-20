# Party WhatsApp document send

**Date:** 2026-10-22
**Status:** Pending user review

## Locked product rules

- Customers and Vendors get a **Send WhatsApp** row action. It opens one party at a time.
- Each selected document is its own WhatsApp message with that document’s PDF attached.
- The new Meta template is `erp_party_document`, language `en`. The existing single-document send stays on `erp_document_pdf`.
- The template body starts with static text and ends with static text:

  Hello {{party_name}}. This is your {{notice_type}}. Please find your {{document_label}} number {{document_number}} dated {{document_date}} from {{company_name}} attached to this message. The total is {{total_amount}}. The due date is {{due_date}}. The balance is {{balance_amount}}. Thank you for your business.

- `notice_type` is one slot for now and for later reminders: `Document notice` on the Customers and Vendors send, or `Friendly reminder`, `Final notice`, or `Overdue notice`.

- Preview and send fill the same values.
- Due date is the earliest due date on that party’s open Collections receivables. Balance is the total still owed on those receivables. Both values are the same on every message in that send. When the party has no open receivable, both say **Not available**.
- **Send** stays disabled until `erp_party_document` is approved on the WhatsApp account that company uses. The product does not submit the template to Meta.
- One Meta failure does not stop the other selected documents. This sheet does not send email.
- The Pakistan mobile used when sending starts is saved on that customer or vendor, including when some rows fail afterward.

## Who can open it

The action is on `/maintain/customers` and `/maintain/vendors`. It shows for a user who can view that list and whose company has the `document-whatsapp` message-template grant. Staff without that grant do not see the action.

## Documents

Posted documents only. Cancelled documents are excluded. At most 25 documents per send.

For a customer:

- Tax invoice (`sale_invoice`)
- Non-tax invoice (`sale_invoice_nontax`)
- Quotation (`sale_quotation`)
- Sale order (`sale_order`)
- Delivery challan (`delivery_challan`)

For a vendor:

- Purchase invoice (`purchase_invoice`)
- Purchase order (`purchase_order`)

Document labels match the existing WhatsApp labels: Tax invoice, Non-tax invoice, Quotation, Sale order, Delivery challan, Purchase invoice, Purchase order.

## Message values

Named parameters, shared by the chat preview and the Graph payload:

| Parameter | Source | Empty fallback |
| --- | --- | --- |
| `party_name` | Customer or vendor name | Customer, or Vendor |
| `document_label` | Fixed label for the document type | Document |
| `document_number` | Document number | — |
| `document_date` | Document date, `22 Oct 2026` | — |
| `company_name` | Seller company name, trailing period removed | Company |
| `total_amount` | Document grand total, `PKR` with thousands separators | PKR 0 |
| `due_date` | Earliest Collections due date, same date format | Not available |
| `balance_amount` | Sum of Collections outstanding, same money format | Not available |

Western digits in every locale. Text parameters are collapsed to one line and capped so Meta does not reject them. The company name cap strips one trailing period, matching the current document template.

## Collections match

Open receivables for the same tenant:

- `deletedAt` is empty
- status is not `paid` or `written_off`
- outstanding amount is greater than zero

A receivable matches the party when its `partyId` is that party. A receivable with an empty `partyId` matches when its trimmed party name equals the customer or vendor name, ignoring case. A receivable with a different `partyId` does not match by name.

Due date is the earliest non-empty `dueDate` among the matches. Balance is the sum of their outstanding amounts. Purchase vendors usually have no receivables, so their messages say **Not available** for both.

## Screen

Desktop uses a wide dialog. The document list is on the left. The WhatsApp chat preview of the focused document is on the right. The preview shows the filled body and a PDF chip for that document.

Below `md`, the dialog is full screen. The list comes first, the preview sits under the list, and **Send** is full width. Controls are at least 44px tall. The existing Customers and Vendors desktop layout stays as it is apart from the new row action.

The party name and WhatsApp number are at the top. The number must be a valid Pakistan mobile (`parsePkMobile`). When it is missing or invalid, **Send** stays disabled until one is entered. When sending starts, that number is saved on the party.

Each row shows type, number, date, and total, with a checkbox. The focused row drives the preview. An empty party shows an empty state and no send.

The footer shows the selected count and **Send**. Checking a 26th document is refused in the list. **Send** is disabled when nothing is selected, the phone is invalid, the company WhatsApp account cannot send, or `erp_party_document` is not approved. The server rejects a request with more than 25 documents.

After sending, each selected row shows **Sent**, **Failed**, or **Skipped**. A failure includes a short plain-language reason.

New dialog copy goes through `t()` in English, Roman Urdu, and اردو. The Meta template body stays English.

## Send path

1. Resolve the company sending account with `resolveCompanyWhatsAppSendingAccount`. Platform credentials follow today’s env checks. A ready company account sends even when `WHATSAPP_ENABLED` is off. An own account that is not ready disables **Send** for the whole sheet.
2. Check that `erp_party_document` is approved on that account’s WABA. The preview still renders from the local body when it is not approved.
3. For each selected document, in list order, render the same PDF the current document WhatsApp send uses, upload it, and send the template with the header document and the named body parameters.
4. Record **Sent** with the message id, **Failed** with the Meta error in plain language, or **Skipped** when the document is no longer posted at send time.
5. Continue after a failure. Stop after the 25th selected document.

Signup OTP, password reset, password-changed, invites, welcome, collections, and the superadmin template test do not use `erp_party_document`. The per-document send button keeps `erp_document_pdf`.

The superadmin Templates page shows `erp_party_document` in the WhatsApp section, with the chat-bubble preview of the body above and the approved / not-approved badge. The company WhatsApp card note adds `erp_party_document` to the templates a company’s own WABA must already have approved.

## Errors

- Template not approved: **Send** disabled. The sheet says `erp_party_document` must be approved on this WhatsApp account.
- Company own account not ready: **Send** disabled. No fallback to the Amekit Sales and Collect number.
- Invalid phone: **Send** disabled until a valid Pakistan mobile is entered.
- No posted documents: empty state.
- PDF render failure or Meta error on one document: that row is **Failed**. The rest continue.
- A document that is no longer posted when its turn arrives: **Skipped**.

Logs record tenant, source, template name, document id, and message id or Meta error code. They omit the access token and the phone number.

## Tests

- The template body does not start or end with a parameter, and the preview string matches the payload parameters.
- Collections due date and balance, including **Not available** when nothing matches.
- A receivable with another `partyId` is not matched by name.
- Customer and vendor document lists include only the posted types above.
- The 25-document cap, and one failure leaving the remaining documents to send.
- The phone used for the send is saved on the party.
- Auth sends, invites, welcome, collections, and `erp_document_pdf` do not call the new template.
- New `t()` keys stay in parity for `npm run check:i18n`.

Browser check on desktop and a phone-width viewport: open the sheet from a customer and from a vendor, focus a document and read the preview, try send while the template is unapproved, and complete a send where one row fails and the others finish.

## Out of scope

- Submitting or editing the template through the Graph API.
- Email from this sheet.
- Drafts, goods receipts, and a combined PDF.
- Sending to more than one party in one action.
