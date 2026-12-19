-- Lake City bill email templates (electricity and rental). Superadmin edits the wording under
-- Templates and grants them per company. The sender picks one by the bill template on the invoice.
-- Mirrors CANONICAL_PLATFORM_TEMPLATES in src/lib/templates/catalog.ts.

INSERT INTO public."PlatformTemplate" (
  id, channel, module, category, name, description, "grantPolicy", "companyEditable",
  "metaTemplateName", variables, definition, "sortOrder", "isActive"
)
VALUES
  (
    'doc_email_bill_electricity',
    'email',
    'sales',
    'document_email',
    'Electricity bill (Lake City)',
    'Email sent with an electricity bill PDF, with the Lake City logo. Picked automatically for electricity bills once granted.',
    'explicit_grant',
    false,
    NULL,
    '["party_name", "invoice_number", "doc_date", "total_amount", "bill_month", "company_name", "signature"]'::jsonb,
    '{"subject": "Electricity bill for {{bill_month}} – Lake City", "bodyText": "Dear Concern,\n\nPlease Find attached file (Electricity Bill) for the M/O {{bill_month}}. Please feel free to contact on info detail mentioned on challan before due date. If you pay online or outside of Lake City Branch please send payment evidence mentioned E. Mail on challan.\n\nCustomer Name: {{party_name}}\nInvoice Number: {{invoice_number}}\n{{signature}}\n\nRegards,\nBilling section\nLake City Management(Pvt)Ltd\n0308-4449696"}'::jsonb,
    106,
    true
  ),
  (
    'doc_email_bill_rental',
    'email',
    'sales',
    'document_email',
    'Rental bill (Lake City)',
    'Email sent with a rental bill PDF, with the Lake City logo. Picked automatically for rental bills once granted.',
    'explicit_grant',
    false,
    NULL,
    '["party_name", "invoice_number", "doc_date", "total_amount", "bill_month", "company_name", "signature"]'::jsonb,
    '{"subject": "Rental bill for {{bill_month}} – Lake City", "bodyText": "Dear Concern,\n\nPlease Find attached file (Rental Bill) for the M/O {{bill_month}}. Please feel free to contact on info detail mentioned on challan before due date. If you pay online or outside of Lake City Branch please send payment evidence mentioned E. Mail on challan.\n\nCustomer Name: {{party_name}}\nInvoice Number: {{invoice_number}}\n{{signature}}\n\nRegards,\nBilling section\nLake City Management(Pvt)Ltd\n0308-4449696"}'::jsonb,
    107,
    true
  )
ON CONFLICT (id) DO NOTHING;
