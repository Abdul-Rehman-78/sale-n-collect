# Party WhatsApp document send Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a user send posted sales and purchase documents to one customer or vendor on WhatsApp, one PDF message at a time, with a chat preview.

**Architecture:** A pure message and Collections matcher fills `erp_party_document`. A server sender resolves the company WhatsApp account, checks template approval, then sends each selected document and keeps going after a failure. Customers and Vendors open that flow from a row action.

**Tech Stack:** Next.js App Router, TypeScript, Vitest, existing WhatsApp Graph client, Collections outstanding helper.

## Global Constraints

- Template name `erp_party_document`, language `en`.
- Body: `Hello {{party_name}}. This is your {{notice_type}}. Please find your {{document_label}} number {{document_number}} dated {{document_date}} from {{company_name}} attached to this message. The total is {{total_amount}}. The due date is {{due_date}}. The balance is {{balance_amount}}. Thank you for your business.`
- Body must not start or end with a parameter.
- Existing `erp_document_pdf` sends stay unchanged.
- At most 25 documents. Posted only. One failure does not stop the rest.
- Due date and balance come from open Collections receivables for that party, or the text `Not available`.
- The phone used when sending starts is saved on the party.
- New UI copy goes through `t()` in English, Roman Urdu, and اردو.

---

### Task 1: Message, matcher, and send runner

**Files:**
- Modify: `src/lib/whatsapp/templates.ts`
- Create: `src/lib/whatsapp/party-document-rules.ts`
- Test: `src/lib/whatsapp/party-document-rules.test.ts`

- [ ] Add the template body, payload builder, Collections summary, document lists, and the runner that continues after a failure.
- [ ] Run `npm test -- src/lib/whatsapp/party-document-rules.test.ts`.

### Task 2: Server load and send

**Files:**
- Create: `src/lib/whatsapp/party-document-send.ts`
- Create: `src/actions/party-whatsapp-send.ts`
- Test: `src/lib/whatsapp/party-document-send.test.ts`

- [ ] Load the party sheet and send selected documents through the company WhatsApp account.
- [ ] Save the phone, reject more than 25 documents, and skip a document that is no longer posted.
- [ ] Run `npm test -- src/lib/whatsapp/party-document-send.test.ts`.

### Task 3: Catalog, company note, and screen

**Files:**
- Modify: `src/lib/superadmin/template-catalog-list.ts`
- Modify: `src/lib/superadmin/template-catalog.ts`
- Modify: `src/actions/superadmin-template-test.ts`
- Modify: `src/lib/whatsapp/company-whatsapp-copy.ts`
- Modify: `src/lib/i18n/static-ur.ts`
- Modify: `src/lib/i18n/static-ur-ar.ts`
- Create: `src/components/whatsapp/party-whatsapp-send-dialog.tsx`
- Modify: `src/app/(erp)/maintain/[entity]/page.tsx`

- [ ] Show the template in superadmin Templates. Do not send it from the template test.
- [ ] Add **Send WhatsApp** on Customers and Vendors when `document-whatsapp` is granted.
- [ ] Run `npm test -- src/lib/superadmin/template-catalog.test.ts src/lib/i18n/i18n-keys.test.ts src/lib/whatsapp/party-document-rules.test.ts src/lib/whatsapp/party-document-send.test.ts`.
