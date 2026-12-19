# Receivables & Collections — quick guide

1. **Superadmin:** enable **Collections** under **Companies → Users → Company modules** (on by default for new policy seeds).
2. **Import:** **Collections → Bulk Import** — CSV or spreadsheet grid; template downloadable on that page.
3. **Work list:** **Pending Cash List** — filter, bulk generate invoices, mark paid, detail drawer.
4. **Board:** drag cards across columns; moving to **Paid** opens the same **Confirm payment** modal as checkbox bulk pay.
5. **Templates:** six system invoice structures (payment request, statement, reminder, etc.) — separate from FBR sale invoice print formats.
6. **Send:** one flow everywhere. The row's primary **Send** (and the kebab's **Send by email** / **Send by WhatsApp**, the detail dialog, Board cards, WhatsApp Billing and Email Billing) opens the same dialog family. **You do not generate first:** a bill without an invoice gets one (idempotent, bill-type layout or company default) when you press Send, and the dialog says "N invoices will be generated". **Generate invoice only** stays in the kebab. Auto-generate needs `collections.invoice.generate`; without it the row asks for an existing invoice. Billing **automations** still skip bills with no invoice (nothing is created unattended). Uses existing **Resend** email and **Meta WhatsApp** (`erp_document_pdf` / `erp_party_document`).
7. **Apply migration** on dev Supabase before use: `supabase/migrations/20261019120000_collections_module.sql`.
