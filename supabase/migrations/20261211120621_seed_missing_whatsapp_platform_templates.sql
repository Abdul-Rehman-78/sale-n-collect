-- Seed PlatformTemplate rows that exist in CANONICAL_PLATFORM_TEMPLATES (src/lib/templates/catalog.ts)
-- but were never inserted into the table. Without these rows, toggling access for them in
-- Superadmin → Templates fails with TenantTemplateConfig_templateId_fkey (23503), because the
-- service falls back to the code seed for reads but the config row still references the table.
--
-- Missing before this migration: wa_payment_thanks_partial, wa_payment_thanks_ur,
-- wa_payment_thanks_partial_ur, wa_fiscalize_review_requested, wa_fiscalize_review_decided.
-- ON CONFLICT keeps any row a superadmin has already edited.

INSERT INTO public."PlatformTemplate" (
  id, channel, module, category, name, description, "grantPolicy", "companyEditable",
  "metaTemplateName", variables, definition, "sortOrder", "isActive"
)
VALUES
  (
    'wa_payment_thanks_partial',
    'whatsapp',
    'collections',
    'billing_whatsapp',
    'erp_payment_thanks_partial',
    'Meta template sent when a collection payment leaves a balance on the invoice.',
    'default_granted',
    false,
    'erp_payment_thanks_partial',
    '["customer_name", "payment_amount", "invoice_no", "remaining_balance"]'::jsonb,
    '{"bodyText": "Dear *{{customer_name}}*,\n\nThank you for your partial payment of *PKR {{payment_amount}}* for invoice *{{invoice_no}}*.\n\nYour remaining balance is *PKR {{remaining_balance}}*.\nKindly settle the remaining amount at your earliest convenience.\n\nThank you for your trust in our company. We truly appreciate your support and look forward to serving you again.\n\nWe would also be happy to assist your friends and family with our services. Your referrals mean a lot to us.\n\nBest Regards,\n\nOur Team"}'::jsonb,
    241,
    true
  ),
  (
    'wa_payment_thanks_ur',
    'whatsapp',
    'collections',
    'billing_whatsapp',
    'erp_payment_thanks',
    'Urdu (ur) translation of erp_payment_thanks, same Meta template name.',
    'default_granted',
    false,
    'erp_payment_thanks',
    '["customer_name", "payment_amount", "invoice_no"]'::jsonb,
    '{"bodyText": "محترم *{{customer_name}}*،\n\nانوائس *{{invoice_no}}* کے لیے آپ کی *PKR {{payment_amount}}* کی ادائیگی کا شکریہ۔\nآپ کا انوائس اب *مکمل طور پر ادا* ہو چکا ہے۔\n\nہماری کمپنی پر آپ کے اعتماد کا بہت شکریہ۔ ہم آپ کے تعاون کی قدر کرتے ہیں اور دوبارہ آپ کی خدمت کے منتظر ہیں۔\n\nہمیں آپ کے دوستوں اور اہلِ خانہ کی بھی اپنی خدمات کے ساتھ مدد کر کے خوشی ہوگی۔ آپ کے ریفرلز ہمارے لیے بہت اہم ہیں۔\n\nنیک تمناؤں کے ساتھ،\n\nہماری ٹیم"}'::jsonb,
    243,
    true
  ),
  (
    'wa_payment_thanks_partial_ur',
    'whatsapp',
    'collections',
    'billing_whatsapp',
    'erp_payment_thanks_partial',
    'Urdu (ur) translation of erp_payment_thanks_partial, same Meta template name.',
    'default_granted',
    false,
    'erp_payment_thanks_partial',
    '["customer_name", "payment_amount", "invoice_no", "remaining_balance"]'::jsonb,
    '{"bodyText": "محترم *{{customer_name}}*،\n\nانوائس *{{invoice_no}}* کے لیے آپ کی *PKR {{payment_amount}}* کی جزوی ادائیگی کا شکریہ۔\n\nآپ کا بقیہ بیلنس *PKR {{remaining_balance}}* ہے۔\nبراہِ کرم بقیہ رقم اپنی سہولت کے مطابق جلد از جلد ادا کر دیں۔\n\nہماری کمپنی پر آپ کے اعتماد کا بہت شکریہ۔ ہم آپ کے تعاون کی قدر کرتے ہیں اور دوبارہ آپ کی خدمت کے منتظر ہیں۔\n\nہمیں آپ کے دوستوں اور اہلِ خانہ کی بھی اپنی خدمات کے ساتھ مدد کر کے خوشی ہوگی۔ آپ کے ریفرلز ہمارے لیے بہت اہم ہیں۔\n\nنیک تمناؤں کے ساتھ،\n\nہماری ٹیم"}'::jsonb,
    244,
    true
  ),
  (
    'wa_fiscalize_review_requested',
    'whatsapp',
    'sales',
    'fiscalize_approval',
    'erp_fiscalize_review_requested',
    'Meta utility template alerting an admin that a posted sale invoice is waiting for their fiscalize approval.',
    'default_granted',
    false,
    'erp_fiscalize_review_requested',
    '["requester_name", "invoice_number", "company_name"]'::jsonb,
    '{"bodyText": "Approval needed: {{requester_name}} asked you to approve sending invoice {{invoice_number}} ({{company_name}}) to FBR. Tap below to review and decide."}'::jsonb,
    246,
    true
  ),
  (
    'wa_fiscalize_review_decided',
    'whatsapp',
    'sales',
    'fiscalize_approval',
    'erp_fiscalize_review_decided',
    'Meta utility template telling the requester whether their fiscalize approval was approved or rejected.',
    'default_granted',
    false,
    'erp_fiscalize_review_decided',
    '["decider_name", "decision_word", "invoice_number", "decision_note"]'::jsonb,
    '{"bodyText": "FBR approval update: {{decider_name}} {{decision_word}} invoice {{invoice_number}}. Note: {{decision_note}}. Tap below for details."}'::jsonb,
    247,
    true
  )
ON CONFLICT (id) DO NOTHING;
