-- Centralized Template Management System (Email, WhatsApp, Invoice/Print)
--
-- PlatformTemplate holds the master catalog across all three channels (email, whatsapp, invoice)
-- and modules (platform, sales, purchases, collections, whatsapp_inbox).
-- TenantTemplateConfig holds per-company grants, defaults, and allowed overrides.

CREATE TABLE IF NOT EXISTS "PlatformTemplate" (
  "id" text PRIMARY KEY,
  "channel" text NOT NULL CHECK ("channel" IN ('email', 'whatsapp', 'invoice')),
  "module" text NOT NULL CHECK ("module" IN ('platform', 'sales', 'purchases', 'collections', 'whatsapp_inbox')),
  "category" text NOT NULL,
  "name" text NOT NULL,
  "description" text NOT NULL DEFAULT '',
  "grantPolicy" text NOT NULL DEFAULT 'default_granted'
    CHECK ("grantPolicy" IN ('platform_only', 'default_granted', 'explicit_grant')),
  "companyEditable" boolean NOT NULL DEFAULT false,
  "metaTemplateName" text,
  "variables" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "definition" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "sortOrder" integer NOT NULL DEFAULT 100,
  "isActive" boolean NOT NULL DEFAULT true,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "platform_template_channel_module_idx"
  ON "PlatformTemplate" ("channel", "module", "sortOrder");

CREATE TABLE IF NOT EXISTS "TenantTemplateConfig" (
  "id" text PRIMARY KEY DEFAULT (gen_random_uuid())::text,
  "tenantId" text NOT NULL,
  "templateId" text NOT NULL REFERENCES "PlatformTemplate"("id") ON DELETE CASCADE,
  "granted" boolean NOT NULL DEFAULT true,
  "isDefault" boolean NOT NULL DEFAULT false,
  "overrideDefinition" jsonb,
  "updatedBy" text,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "tenant_template_config_tenant_template_unique" UNIQUE ("tenantId", "templateId")
);

CREATE INDEX IF NOT EXISTS "tenant_template_config_tenant_idx"
  ON "TenantTemplateConfig" ("tenantId", "granted");

CREATE INDEX IF NOT EXISTS "tenant_template_config_template_idx"
  ON "TenantTemplateConfig" ("templateId");

-- Service-role only, matching all other ERP and platform control-plane tables.
REVOKE ALL ON TABLE "PlatformTemplate" FROM anon, authenticated;
REVOKE ALL ON TABLE "TenantTemplateConfig" FROM anon, authenticated;

ALTER TABLE "PlatformTemplate" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "TenantTemplateConfig" ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'PlatformTemplate' AND policyname = 'platform_template_service_role'
  ) THEN
    CREATE POLICY "platform_template_service_role"
      ON "PlatformTemplate"
      FOR ALL
      TO service_role
      USING (true)
      WITH CHECK (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'TenantTemplateConfig' AND policyname = 'tenant_template_config_service_role'
  ) THEN
    CREATE POLICY "tenant_template_config_service_role"
      ON "TenantTemplateConfig"
      FOR ALL
      TO service_role
      USING (true)
      WITH CHECK (true);
  END IF;
END $$;

-- Seed canonical master templates across Email, WhatsApp, and Invoice/Print channels.
INSERT INTO "PlatformTemplate" (
  "id", "channel", "module", "category", "name", "description",
  "grantPolicy", "companyEditable", "metaTemplateName", "variables", "definition", "sortOrder"
) VALUES
  -- 1. Platform / Auth / Team / Onboarding Emails
  ('email_signup_otp', 'email', 'platform', 'auth', 'Verification code',
   '6-digit OTP sent during self-signup email verification.',
   'platform_only', false, NULL, '["code"]'::jsonb,
   '{"subject": "Your JadeedX ERP verification code", "headline": "Your verification code"}'::jsonb, 10),
  ('email_invitation', 'email', 'platform', 'team', 'Team invitation',
   'Invitation email sent when an admin invites a team member.',
   'platform_only', false, NULL, '["company_name", "accept_url", "expires_at", "role"]'::jsonb,
   '{"subject": "JadeedX ERP: Set up your account for {{company_name}}", "headline": "Account setup for {{company_name}}"}'::jsonb, 20),
  ('email_password_reset_otp', 'email', 'platform', 'auth', 'Password reset code',
   '6-digit OTP sent when a user requests a password reset.',
   'platform_only', false, NULL, '["code", "expires_in_minutes"]'::jsonb,
   '{"subject": "Your JadeedX ERP password reset code", "headline": "Your reset code"}'::jsonb, 30),
  ('email_password_changed', 'email', 'platform', 'auth', 'Password updated',
   'Security notification sent after a user or admin updates a password.',
   'platform_only', false, NULL, '["sign_in_url"]'::jsonb,
   '{"subject": "Your JadeedX ERP password was updated", "headline": "Password updated"}'::jsonb, 40),
  ('email_welcome', 'email', 'platform', 'onboarding', 'Welcome (active)',
   'Onboarding welcome email when a company workspace is active.',
   'platform_only', false, NULL, '["name", "company_name", "sign_in_url"]'::jsonb,
   '{"subject": "You''re all set on JadeedX ERP", "headline": "Congratulations"}'::jsonb, 50),
  ('email_welcome_pending', 'email', 'platform', 'onboarding', 'Welcome (pending approval)',
   'Onboarding email when a newly registered company awaits superadmin approval.',
   'platform_only', false, NULL, '["name", "company_name", "sign_in_url"]'::jsonb,
   '{"subject": "Welcome to JadeedX ERP — {{company_name}}", "headline": "Congratulations"}'::jsonb, 60),

  -- 2. Branded Document Email Shells (Explicit Superadmin Grant)
  ('email_document_followup', 'email', 'sales', 'followup_shell', 'Document follow-up (branded)',
   'JadeedX branded HTML shell with company print logo and footer for manual document sends.',
   'explicit_grant', true, NULL, '["party_name", "invoice_number", "doc_date", "total_amount", "company_name"]'::jsonb,
   '{"brand": "jadeedx", "subject": "Invoice {{invoice_number}} – {{total_amount}}", "bodyHtml": "<p>Dear {{party_name}},</p>\n<p>Please find attached invoice {{invoice_number}} dated {{doc_date}} for {{total_amount}}.</p>\n<p>Thank you for your business.</p>"}'::jsonb, 70),
  ('email_document_followup_isp', 'email', 'sales', 'followup_shell', 'ISP Engineering email',
   'ISP Engineering branded HTML shell with executive header and footer for manual document sends.',
   'explicit_grant', true, NULL, '["party_name", "invoice_number", "doc_date", "total_amount", "company_name"]'::jsonb,
   '{"brand": "isp", "subject": "Invoice {{invoice_number}} – {{total_amount}}", "bodyHtml": "<p>Dear {{party_name}},</p>\n<p>Please find attached invoice {{invoice_number}} dated {{doc_date}} for {{total_amount}}.</p>\n<p>Thank you for your business.</p>"}'::jsonb, 80),

  -- 3. Sales & Purchase Document Email Templates (Default Granted, Company Editable)
  ('doc_email_sale_invoice', 'email', 'sales', 'document_email', 'Sale Invoice (Tax)',
   'Default email subject and body when sending a Tax Sale Invoice.',
   'default_granted', true, NULL, '["party_name", "invoice_number", "doc_date", "total_amount", "due_date", "bank_details", "signature"]'::jsonb,
   '{"documentType": "sale_invoice", "subject": "Invoice {{invoice_number}} – {{total_amount}}", "bodyText": "Dear {{party_name}},\n\nPlease find attached invoice {{invoice_number}} dated {{doc_date}} for {{total_amount}}.\n\nPayment is due by {{due_date}}.\n\n{{bank_details}}\n\n{{signature}}"}'::jsonb, 100),
  ('doc_email_sale_invoice_nontax', 'email', 'sales', 'document_email', 'Sale Invoice (Non-Tax)',
   'Default email subject and body when sending a Non-Tax Sale Invoice.',
   'default_granted', true, NULL, '["party_name", "invoice_number", "doc_date", "total_amount", "due_date", "bank_details", "signature"]'::jsonb,
   '{"documentType": "sale_invoice_nontax", "subject": "Invoice {{invoice_number}} – {{total_amount}}", "bodyText": "Dear {{party_name}},\n\nPlease find attached invoice {{invoice_number}} dated {{doc_date}} for {{total_amount}}.\n\nPayment is due by {{due_date}}.\n\n{{bank_details}}\n\n{{signature}}"}'::jsonb, 105),
  ('doc_email_sale_quotation', 'email', 'sales', 'document_email', 'Sale Quotation',
   'Default email subject and body when sending a Sale Quotation.',
   'default_granted', true, NULL, '["party_name", "doc_number", "doc_date", "currency", "total_amount", "items_table", "signature", "company_name"]'::jsonb,
   '{"documentType": "sale_quotation", "subject": "Quotation {{doc_number}} – {{company_name}}", "bodyText": "Dear {{party_name}},\n\nPlease find attached Quotation {{doc_number}} dated {{doc_date}} for {{currency}} {{total_amount}}.\n\n{{items_table}}\n\n{{signature}}"}'::jsonb, 110),
  ('doc_email_sale_order', 'email', 'sales', 'document_email', 'Sale Order',
   'Default email subject and body when sending a Sale Order.',
   'default_granted', true, NULL, '["party_name", "doc_number", "doc_date", "currency", "total_amount", "items_table", "signature", "company_name"]'::jsonb,
   '{"documentType": "sale_order", "subject": "Sale Order {{doc_number}} – {{company_name}}", "bodyText": "Dear {{party_name}},\n\nPlease find attached Sale Order {{doc_number}} dated {{doc_date}} for {{currency}} {{total_amount}}.\n\n{{items_table}}\n\n{{signature}}"}'::jsonb, 115),
  ('doc_email_delivery_challan', 'email', 'sales', 'document_email', 'Delivery Challan',
   'Default email subject and body when sending a Delivery Challan.',
   'default_granted', true, NULL, '["party_name", "doc_number", "doc_date", "items_table", "signature"]'::jsonb,
   '{"documentType": "delivery_challan", "subject": "Delivery Challan {{doc_number}} – goods dispatched", "bodyText": "Dear {{party_name}},\n\nPlease find attached Delivery Challan {{doc_number}} dated {{doc_date}}.\n\nKindly acknowledge receipt of the goods listed below.\n\n{{items_table}}\n\n{{signature}}"}'::jsonb, 120),
  ('doc_email_credit_note', 'email', 'sales', 'document_email', 'Credit Note / Sale Return',
   'Default email subject and body when sending a Credit Note.',
   'default_granted', true, NULL, '["party_name", "doc_number", "doc_date", "currency", "total_amount", "items_table", "signature", "company_name"]'::jsonb,
   '{"documentType": "credit_note", "subject": "Credit Note {{doc_number}} – {{company_name}}", "bodyText": "Dear {{party_name}},\n\nPlease find attached Credit Note {{doc_number}} dated {{doc_date}} for {{currency}} {{total_amount}}.\n\n{{items_table}}\n\n{{signature}}"}'::jsonb, 125),
  ('doc_email_purchase_order', 'email', 'purchases', 'document_email', 'Purchase Order',
   'Default email subject and body when sending a Purchase Order.',
   'default_granted', true, NULL, '["party_name", "doc_number", "doc_date", "currency", "total_amount", "items_table", "signature", "company_name"]'::jsonb,
   '{"documentType": "purchase_order", "subject": "Purchase Order {{doc_number}} – {{company_name}}", "bodyText": "Dear {{party_name}},\n\nPlease find attached Purchase Order {{doc_number}} dated {{doc_date}} for {{currency}} {{total_amount}}.\n\nKindly confirm acceptance and delivery as per the agreed terms.\n\n{{items_table}}\n\n{{signature}}"}'::jsonb, 130),
  ('doc_email_purchase_invoice', 'email', 'purchases', 'document_email', 'Purchase Invoice',
   'Default email subject and body when sending a Purchase Invoice.',
   'default_granted', true, NULL, '["party_name", "doc_number", "doc_date", "currency", "total_amount", "items_table", "signature", "company_name"]'::jsonb,
   '{"documentType": "purchase_invoice", "subject": "Purchase Invoice {{doc_number}} – {{company_name}}", "bodyText": "Dear {{party_name}},\n\nPlease find attached Purchase Invoice {{doc_number}} dated {{doc_date}} for {{currency}} {{total_amount}}.\n\nKindly confirm acceptance and delivery as per the agreed terms.\n\n{{items_table}}\n\n{{signature}}"}'::jsonb, 135),
  ('doc_email_debit_note', 'email', 'purchases', 'document_email', 'Debit Note / Purchase Return',
   'Default email subject and body when sending a Debit Note.',
   'default_granted', true, NULL, '["party_name", "doc_number", "doc_date", "currency", "total_amount", "items_table", "signature", "company_name"]'::jsonb,
   '{"documentType": "debit_note", "subject": "Debit Note {{doc_number}} – {{company_name}}", "bodyText": "Dear {{party_name}},\n\nPlease find attached Debit Note {{doc_number}} dated {{doc_date}} for {{currency}} {{total_amount}}.\n\n{{items_table}}\n\n{{signature}}"}'::jsonb, 140),
  ('doc_email_payment_reminder', 'email', 'sales', 'document_email', 'Payment Reminder (Document)',
   'Default email subject and body for document-level payment reminders.',
   'default_granted', true, NULL, '["party_name", "invoice_number", "doc_date", "currency", "amount_due", "due_date", "bank_details", "signature"]'::jsonb,
   '{"documentType": "payment_reminder", "subject": "Payment reminder: Invoice {{invoice_number}} – {{currency}} {{amount_due}} due {{due_date}}", "bodyText": "Dear {{party_name}},\n\nThis is a courteous reminder that Invoice {{invoice_number}} dated {{doc_date}} for {{currency}} {{amount_due}} remains outstanding. The due date is {{due_date}}.\n\nPlease arrange payment at your earliest convenience.\n\n{{bank_details}}\n\n{{signature}}"}'::jsonb, 145),
  ('doc_email_payment_receipt', 'email', 'sales', 'document_email', 'Payment Receipt',
   'Default email subject and body when confirming payment against an invoice.',
   'default_granted', true, NULL, '["party_name", "invoice_number", "currency", "total_amount", "signature"]'::jsonb,
   '{"documentType": "payment_receipt", "subject": "Payment received – {{currency}} {{total_amount}}", "bodyText": "Dear {{party_name}},\n\nThank you for your payment of {{currency}} {{total_amount}} against Invoice {{invoice_number}}.\n\n{{signature}}"}'::jsonb, 150),

  -- 4. Collections Email Templates (Dispatch + Billing Reminders)
  ('col_email_invoice_dispatch', 'email', 'collections', 'collection_dispatch', 'Collection Invoice Dispatch (Email)',
   'Default email subject and body when dispatching a collection invoice from Pending Cash List.',
   'default_granted', true, NULL, '["party_name", "invoice_no", "amount", "due_date", "company_name", "reference", "description"]'::jsonb,
   '{"subject": "Payment request {{invoice_no}} — {{company_name}}", "bodyText": "Dear {{party_name}},\n\nThis is a payment request from {{company_name}} for PKR {{amount}} (invoice {{invoice_no}}, due {{due_date}}).\n\nThe invoice PDF is attached. Please share the payment reference once transferred.\n\nThank you,\n{{company_name}}"}'::jsonb, 175),
  ('col_email_first_notice', 'email', 'collections', 'billing_reminder', 'First notice (Email Billing)',
   'First notice email template for Collections Email Billing.',
   'default_granted', true, NULL, '["party_name", "invoice_no", "amount", "balance", "due_date", "days_overdue", "company_name"]'::jsonb,
   '{"noticeName": "First notice", "isDefault": true, "subject": "Invoice {invoice_no} from {company_name}", "bodyText": "Respected {party_name},\n\nAssalam-o-Alaikum,\n\nIt is to inform you that your Income Tax Return for this Tax Year has been successfully filed.\n\nWe therefore attach herewith our invoice for Professional Services with the following details:\n\nInvoice Number: {invoice_no}\nDue date: {due_date}\nFrom: {company_name}\n\nThe total is {amount}.\nOutstanding balance: {balance}.\n\nYou are kindly requested to clear the outstanding amount at your earliest convenience by depositing cash at our office or transferring the amount to our designated bank account.\n\nWe sincerely appreciate your trust in our services and look forward to your continued support and valuable referrals.\n\nThanks & Regards,\n{company_name}"}'::jsonb, 160),
  ('col_email_friendly_reminder', 'email', 'collections', 'billing_reminder', 'Friendly reminder (Email Billing)',
   'Polite payment reminder email template for Collections Email Billing.',
   'default_granted', true, NULL, '["party_name", "invoice_no", "amount", "balance", "due_date", "days_overdue", "company_name"]'::jsonb,
   '{"noticeName": "Friendly reminder", "isDefault": false, "subject": "Payment reminder: invoice {invoice_no} from {company_name}", "bodyText": "Dear {party_name},\n\nThis is a friendly reminder that invoice {invoice_no} has an outstanding balance of {balance} (due {due_date}).\nThe invoice is attached for your reference.\n\nIf you have already paid, please ignore this message.\n\nRegards,\n{company_name}"}'::jsonb, 162),
  ('col_email_overdue_notice', 'email', 'collections', 'billing_reminder', 'Overdue notice (Email Billing)',
   'Overdue follow-up email template for Collections Email Billing.',
   'default_granted', true, NULL, '["party_name", "invoice_no", "amount", "balance", "due_date", "days_overdue", "company_name"]'::jsonb,
   '{"noticeName": "Overdue notice", "isDefault": false, "subject": "Overdue: invoice {invoice_no} - {balance} outstanding", "bodyText": "Dear {party_name},\n\nInvoice {invoice_no} was due on {due_date} and is now {days_overdue} day(s) overdue. The outstanding balance is {balance}.\nPlease arrange payment at your earliest convenience. The invoice is attached.\n\nRegards,\n{company_name}"}'::jsonb, 165),
  ('col_email_final_notice', 'email', 'collections', 'billing_reminder', 'Final notice (Email Billing)',
   'Urgent final notice email template for Collections Email Billing.',
   'default_granted', true, NULL, '["party_name", "invoice_no", "amount", "balance", "due_date", "days_overdue", "company_name"]'::jsonb,
   '{"noticeName": "Final notice", "isDefault": false, "subject": "Final notice: invoice {invoice_no}", "bodyText": "Dear {party_name},\n\nDespite earlier reminders, invoice {invoice_no} ({balance}) remains unpaid. Please settle this balance immediately or contact us if there is an issue.\n\nRegards,\n{company_name}"}'::jsonb, 170),

  -- 5. WhatsApp Templates (Platform, Documents, Collections, Inbox)
  ('wa_signup_otp', 'whatsapp', 'platform', 'auth', 'salesflow_auth (signup)',
   'Meta authentication template with copy-code button used for signup OTP.',
   'platform_only', false, 'salesflow_auth', '["1"]'::jsonb,
   '{"bodyText": "{{1}} is your verification code. For your security, do not share this code with anyone."}'::jsonb, 200),
  ('wa_password_reset_otp', 'whatsapp', 'platform', 'auth', 'salesflow_auth (reset)',
   'Meta authentication template with copy-code button used for password reset OTP.',
   'platform_only', false, 'salesflow_auth', '["1"]'::jsonb,
   '{"bodyText": "{{1}} is your verification code. For your security, do not share this code with anyone."}'::jsonb, 205),
  ('wa_invite', 'whatsapp', 'platform', 'team', 'jadeedx_invite',
   'Meta utility template sent when inviting a team member via WhatsApp.',
   'default_granted', false, 'jadeedx_invite', '["company_name", "role", "invite_token"]'::jsonb,
   '{"bodyText": "You have been invited to join {{company_name}} as {{role}} on JadeedX ERP. Tap the button below to accept and set up your account."}'::jsonb, 210),
  ('wa_password_changed', 'whatsapp', 'platform', 'auth', 'erp_password_changed',
   'Meta utility template notifying a user that their password was updated.',
   'platform_only', false, 'erp_password_changed', '["user_name", "company_name"]'::jsonb,
   '{"bodyText": "Hello {{user_name}}, the password for your {{company_name}} JadeedX ERP account was updated. If this was not you, contact your administrator."}'::jsonb, 215),
  ('wa_welcome', 'whatsapp', 'platform', 'onboarding', 'erp_welcome',
   'Meta utility template welcoming a user after workspace creation.',
   'default_granted', false, 'erp_welcome', '["user_name", "company_name", "next_step"]'::jsonb,
   '{"bodyText": "Hi {{user_name}}, welcome to {{company_name}} on JadeedX ERP. Next step: {{next_step}} We are glad to have you."}'::jsonb, 220),
  ('wa_document_pdf', 'whatsapp', 'sales', 'document_whatsapp', 'erp_document_pdf',
   'Meta utility template with PDF header for sending invoices and collection payment requests.',
   'explicit_grant', false, 'erp_document_pdf', '["document_label", "document_number", "company_name", "total_amount"]'::jsonb,
   '{"bodyText": "Please see the attached *{{document_label}}* *{{document_number}}* \n\nFrom *{{company_name}}*. \n\nTotal: *{{total_amount}}*. \n\nThank you for your business.", "footerText": "JadeedX Document Delivery"}'::jsonb, 225),
  ('wa_party_document', 'whatsapp', 'collections', 'billing_whatsapp', 'erp_party_document',
   'Meta utility template with PDF header for customer/vendor document notices and Friendly/Overdue billing reminders.',
   'default_granted', false, 'erp_party_document', '["party_name", "notice_type", "document_label", "document_number", "document_date", "company_name", "total_amount", "due_date", "balance_amount"]'::jsonb,
   '{"bodyText": "Hello {{party_name}}. This is your {{notice_type}}. Please find your {{document_label}} number {{document_number}} dated {{document_date}} from {{company_name}} attached to this message. The total is {{total_amount}}. The due date is {{due_date}}. The balance is {{balance_amount}}. Thank you for your business."}'::jsonb, 230),
  ('wa_party_document_first_notice', 'whatsapp', 'collections', 'billing_whatsapp', 'erp_party_document_first_notice',
   'Meta utility template with PDF header for First Notice billing reminders.',
   'default_granted', false, 'erp_party_document_first_notice', '["party_name", "document_label", "document_number", "document_date", "company_name", "total_amount"]'::jsonb,
   '{"bodyText": "Respected *{{party_name}}.* \n\nAssalam-o-Alaikum,\n\nIt is to inform you that your Income Tax Return for this Tax Year has been successfully filed.\n\nWe therefore attach herewith our invoice for Professional Services with the following details:\n\n*{{document_label}}*  Number *{{document_number}}*\nDated *{{document_date}}*\nFrom *{{company_name}}*.\n\nThe total is *{{total_amount}}*. \n\nYou are kindly requested to clear the outstanding amount at your earliest convenience by depositing cash at our office or transferring the amount to our designated bank account.\n\nWe sincerely appreciate your trust in our services and look forward to your continued support and valuable referrals.\n\nThanks & Regards,"}'::jsonb, 235),
  ('wa_payment_thanks', 'whatsapp', 'collections', 'billing_whatsapp', 'erp_payment_thanks',
   'Meta template sent automatically when a collection payment is confirmed.',
   'default_granted', false, 'erp_payment_thanks', '["customer_name", "payment_amount"]'::jsonb,
   '{"bodyText": "Dear {{customer_name}},\n\nThank you for your payment of *PKR {{payment_amount}}*.\n\nThank you for your trust in *MAB Tax and Corporate Consultants*. We truly appreciate your support and look forward to serve you again.\n\nWe would also be happy to assist your friends and family with our services. Your referrals mean a lot to us.\n\nBest Regards,\n\nTeam MAB"}'::jsonb, 240),
  ('wa_ai_handoff', 'whatsapp', 'whatsapp_inbox', 'team', 'erp_ai_handoff',
   'Meta utility template alerting team members when an AI inbox conversation needs a human.',
   'default_granted', false, 'erp_ai_handoff', '["customer_name", "handoff_reason"]'::jsonb,
   '{"bodyText": "Client: {{customer_name}}\nAsked: {{handoff_reason}}\nOpen inbox: https://erp.jadeedx.com/whatsapp/inbox"}'::jsonb, 245),
  ('col_wa_invoice_dispatch', 'whatsapp', 'collections', 'collection_dispatch', 'Collection Invoice Dispatch (WhatsApp Text)',
   'Text fallback template for Collections invoice dispatch on WhatsApp.',
   'default_granted', true, NULL, '["party_name", "invoice_no", "amount", "due_date", "company_name", "reference", "description"]'::jsonb,
   '{"bodyText": "Payment request {{invoice_no}} of PKR {{amount}} from {{company_name}}, due {{due_date}}."}'::jsonb, 250),

  -- 6. Invoice & Print Templates (ERP/FBR & Collections Structures & Page-2 Flyer)
  ('inv_fbr_tax_standard', 'invoice', 'sales', 'fbr_tax_invoice', 'Standard FBR Tax Invoice',
   'Master A4 Tax Invoice print format with seller/buyer blocks, HS code, UOM, sales tax, further tax, FBR QR block, and customizable branding.',
   'default_granted', true, NULL, '["company_name", "seller_ntn", "seller_strn", "invoice_number", "invoice_date", "po_number", "delivery_challan", "party_name", "fbr_invoice_no"]'::jsonb,
   '{"layoutKey": "fbr_tax_standard", "heading": "TAX INVOICE", "logoPosition": "left", "logoSize": 64, "fbrAlign": "right", "showPoNumber": true, "showDeliveryChallan": true, "showNotes": true, "showSellerAddress": true, "showSellerStrn": true, "showBuyerAddress": true, "notesLabel": "Notes:", "footerText": ""}'::jsonb, 300),
  ('inv_col_standard', 'invoice', 'collections', 'collection_print', 'Standard Invoice (Collections)',
   'Classic itemised collection invoice — one receivable per invoice.',
   'default_granted', true, NULL, '[]'::jsonb,
   '{"structureId": "standard", "titleText": "INVOICE", "compact": false, "showQtyRate": true, "showBankDetails": true}'::jsonb, 310),
  ('inv_col_payment_request', 'invoice', 'collections', 'collection_print', 'Payment Request (Collections)',
   'Compact pay-now layout with a large amount and bank details. Best for WhatsApp.',
   'default_granted', true, NULL, '[]'::jsonb,
   '{"structureId": "payment_request", "titleText": "PAYMENT REQUEST", "compact": true, "showQtyRate": false, "showBankDetails": true}'::jsonb, 315),
  ('inv_col_statement', 'invoice', 'collections', 'collection_print', 'Consolidated Statement (Collections)',
   'One document per company listing many receivables as line items.',
   'default_granted', true, NULL, '[]'::jsonb,
   '{"structureId": "statement", "titleText": "STATEMENT OF ACCOUNT", "compact": false, "showQtyRate": true, "showBankDetails": true}'::jsonb, 320),
  ('inv_col_reminder', 'invoice', 'collections', 'collection_print', 'Reminder / Overdue Notice (Collections)',
   'References the original amount and shows days overdue; firm but polite.',
   'default_granted', true, NULL, '[]'::jsonb,
   '{"structureId": "reminder", "titleText": "PAYMENT REMINDER", "compact": true, "showQtyRate": false, "showBankDetails": true}'::jsonb, 325),
  ('inv_col_proforma', 'invoice', 'collections', 'collection_print', 'Proforma Invoice (Collections)',
   'Quotation-style document for work not yet formally billed.',
   'default_granted', true, NULL, '[]'::jsonb,
   '{"structureId": "proforma", "titleText": "PROFORMA INVOICE", "compact": false, "showQtyRate": true, "showBankDetails": true}'::jsonb, 330),
  ('inv_col_quotation', 'invoice', 'collections', 'collection_print', 'Quotation (Collections)',
   'Invoice-style quotation without an invoice number, due date, bank details, or a second page.',
   'default_granted', true, NULL, '[]'::jsonb,
   '{"structureId": "quotation", "titleText": "QUOTATION", "compact": false, "showQtyRate": true, "showBankDetails": false}'::jsonb, 335),
  ('inv_col_claim', 'invoice', 'collections', 'collection_print', 'Employee / Individual Claim (Collections)',
   'Simplified layout for non-company parties.',
   'default_granted', true, NULL, '[]'::jsonb,
   '{"structureId": "claim", "titleText": "PAYMENT CLAIM", "compact": true, "showQtyRate": false, "showBankDetails": true}'::jsonb, 340),
  ('inv_col_flyer_mab', 'invoice', 'collections', 'collection_flyer', 'Professional tax & consultancy flyer (Page 2)',
   'Optional A4 marketing flyer appended as Page 2 on non-quotation collection invoices.',
   'explicit_grant', false, NULL, '[]'::jsonb,
   '{"flyerId": "mab-consultancy"}'::jsonb, 350)
ON CONFLICT ("id") DO UPDATE SET
  "channel" = EXCLUDED."channel",
  "module" = EXCLUDED."module",
  "category" = EXCLUDED."category",
  "name" = EXCLUDED."name",
  "description" = EXCLUDED."description",
  "grantPolicy" = EXCLUDED."grantPolicy",
  "companyEditable" = EXCLUDED."companyEditable",
  "metaTemplateName" = EXCLUDED."metaTemplateName",
  "variables" = EXCLUDED."variables",
  "definition" = COALESCE("PlatformTemplate"."definition", EXCLUDED."definition"),
  "sortOrder" = EXCLUDED."sortOrder",
  "updatedAt" = now();

-- Backfill TenantTemplateConfig from existing AppSetting grants (`tenant_message_template_grants_v1` & `tenant_collection_flyer_grant_v1`)
DO $$
DECLARE
  rec RECORD;
  elem text;
BEGIN
  FOR rec IN
    SELECT "tenantId", "value"
    FROM "AppSetting"
    WHERE "key" = 'tenant_message_template_grants_v1'
      AND "tenantId" IS NOT NULL
      AND "tenantId" <> 'platform'
  LOOP
    BEGIN
      FOR elem IN SELECT jsonb_array_elements_text(rec."value"::jsonb)
      LOOP
        IF elem = 'document-followup' THEN
          INSERT INTO "TenantTemplateConfig" ("tenantId", "templateId", "granted", "updatedAt")
          VALUES (rec."tenantId", 'email_document_followup', true, now())
          ON CONFLICT ("tenantId", "templateId") DO UPDATE SET "granted" = true, "updatedAt" = now();
        ELSIF elem = 'document-followup-isp' THEN
          INSERT INTO "TenantTemplateConfig" ("tenantId", "templateId", "granted", "updatedAt")
          VALUES (rec."tenantId", 'email_document_followup_isp', true, now())
          ON CONFLICT ("tenantId", "templateId") DO UPDATE SET "granted" = true, "updatedAt" = now();
        ELSIF elem = 'document-whatsapp' THEN
          INSERT INTO "TenantTemplateConfig" ("tenantId", "templateId", "granted", "updatedAt")
          VALUES (rec."tenantId", 'wa_document_pdf', true, now())
          ON CONFLICT ("tenantId", "templateId") DO UPDATE SET "granted" = true, "updatedAt" = now();
        END IF;
      END LOOP;
    EXCEPTION WHEN OTHERS THEN
      -- Ignore malformed JSON in legacy setting rows
      NULL;
    END;
  END LOOP;

  FOR rec IN
    SELECT "tenantId", "value"
    FROM "AppSetting"
    WHERE "key" = 'tenant_collection_flyer_grant_v1'
      AND "tenantId" IS NOT NULL
      AND "tenantId" <> 'platform'
  LOOP
    IF rec."value" LIKE '%mab-consultancy%' THEN
      INSERT INTO "TenantTemplateConfig" ("tenantId", "templateId", "granted", "updatedAt")
      VALUES (rec."tenantId", 'inv_col_flyer_mab', true, now())
      ON CONFLICT ("tenantId", "templateId") DO UPDATE SET "granted" = true, "updatedAt" = now();
    END IF;
  END LOOP;
END $$;
