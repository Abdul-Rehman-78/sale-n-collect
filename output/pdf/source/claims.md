# Internal product claim checklist

Research and source review: 15 October 2026. This is internal production evidence, not an additional brochure page. Checked against the current local implementation; this does not certify a particular tenant's production configuration.

| Brochure claim | Implementation evidence | Copy boundary |
|---|---|---|
| Starting from just Rs 34,999/year | Price supplied directly by the user on 15 October 2026 | Annual starting price only. No tax, setup-fee, discount, included-service or custom-development pricing assumptions added. |
| Connected sales, purchasing and stock documents | `src/lib/nav.ts`, `src/actions/documents.ts`, `src/lib/posting.ts` | Stock movements and location-aware records; no claim of advanced forecasting or a live inventory-report module. |
| Dashboard and business insights | `src/components/dashboard-overview.tsx`, `src/actions/financial-insights.ts` | Operational and financial visibility; no invented ROI or savings percentages. |
| PDF and Excel business reports | `src/actions/business-report.ts`, `src/lib/reports/business-report-excel.ts`, `src/lib/reports/business-report-pdf-chromium.ts` | Business Analysis export from Insights, not the separate Reports module marked Launching soon. |
| PDF, scan and image extraction | `src/lib/purchase-import/source-file.ts`, `src/lib/purchase-import/classify-pdf.ts`, `src/lib/purchase-import/extract.ts` | Three supported purchase document types; human review before draft creation. No guaranteed extraction accuracy. |
| Vendor and catalog matching | `src/lib/purchase-import/review-suggestions.ts`, `src/components/purchase-import-review.tsx` | Suggestions based on registration/name and item code/name; user confirms matches. |
| Duplicate handling and import-to-draft linking | `src/actions/purchase-imports.ts`, `src/lib/purchase-import/review-model.ts` | Existing-file duplicate handling and draft relationships; no general semantic matching of arbitrary documents. |
| PO to GRN to purchase invoice trail | `src/actions/documents.ts` conversion branch; `src/lib/analytics/document-chain.ts` | User-driven document conversion preserves the source relationship. |
| AI smart assistant | `src/lib/llm/insights/insights-assistant-types.ts`, `src/lib/analytics/insights-assistant-tools.ts`, `src/components/erp-ai-assistant-widget.tsx` | Read-only company-data questions about sales, purchases, documents and FBR. No autonomous document edits. Demo answer is fixture data. |
| English, Roman Urdu and Urdu interface options | `src/lib/i18n/locale.ts`, `src/components/language-provider.tsx` | Three language options and Urdu RTL; no claim every legacy screen is fully translated. |
| Automatic HS-code detection | `src/actions/fbr-hs-lookup.ts`, `src/lib/line-hs-autofill-client.ts`, `src/lib/fbr-hs-reference.ts` | Item-name lookup suggests/fills HS codes from the reference; users review/override. No classification accuracy or tax-advice guarantee. |
| FBR validation and submission | `src/lib/fbr-api.ts`, `src/lib/fbr-payload.ts`, `src/actions/documents.ts` | Company/FBR configuration comes first. Success returns the FBR number and QR; no certification or guaranteed acceptance claim. |
| Editable print templates | `src/lib/print-format-editor.ts`, `src/components/document-print-view.tsx` | Company branding, optional fields and template selection. The image is the existing print component with fictional data. |
| Invoice snapshot bundle | Sale invoice detail download flow; `src/lib/invoice-print-frame.ts` and invoice PDF endpoint | PDF, screen image and FBR audit trail, subject to the user's assigned permissions. |
| Branded email and AI drafting | `src/actions/document-email.ts`, `src/lib/document-email/compose-ai.ts`, `src/lib/document-email/send-document-email.ts` | Actual outbound delivery and editable templates; SMTP settings are stored for future support, so arbitrary SMTP transport is not advertised. |
| WhatsApp PDF delivery | `src/lib/whatsapp/send-document.ts`, `src/lib/whatsapp/templates.ts` | Requires configured sender and approved templates. No implication that any free-form WhatsApp message can be sent. |
| Custom solutions and mixed-document sorting/splitting | User-confirmed service offering; https://www.jadeedx.com/services/ai-automation | Clearly labeled custom development. Automatic splitting of mixed PDFs is not advertised as a shipped ERP feature. |

## External references

- FBR digital invoicing technical assistance: https://fbr.gov.pk/di-technical-assistance/173967/173970
- FBR API technical specification: https://download1.fbr.gov.pk/Docs/20256596455967TechnicalDocumentationforDIAPI.pdf
- JadeedX tailored automation services: https://www.jadeedx.com/services/ai-automation

## Demo consistency

- Atlas Trading, Northline Packaging, Crescent Retail, Unity Stores, Harbor Supplies and Ayesha Khan are fictional showcase data.
- Purchase source: 100 cartons x PKR 350 + 50 tape rolls x PKR 300 = PKR 50,000; 18% tax = PKR 9,000; total = PKR 59,000.
- Sale invoice SI-0126: two PKR 50,000 lines; 18% tax = PKR 18,000; total = PKR 118,000.
- Monthly dashboard: PKR 2,480,000 / 128 invoices = PKR 19,375 average; 125 / 128 fiscalized = 97.7% rounded; 3 pending.
- No production FBR API calls, real email/WhatsApp sends, account changes or database writes were performed for these assets.
- The invoice mockup includes a demonstration QR to the left of the FBR sticker. It encodes `JADEEDX ERP DEMO | SI-0126 | NOT SUBMITTED TO FBR`, not an FBR validation link. The invoice remains marked DEMO - NOT SUBMITTED. The capture-only stylesheet controls this QR placement; the product implementation was not modified.
- Desktop and mobile product captures use the existing React components, with fictional props and server-action stubs. Final brochure screens show the desktop dashboard, mobile dashboard, mobile sale-invoice list and invoice print preview. The invoice list has 128 posted invoices, 125 fiscalized, and 3 pending, totaling PKR 2,480,000, consistent with the dashboard. Device frames are decorative vectors and do not alter the captured interface.

## Urdu edition capture evidence

The Urdu brochure uses the existing product's `LanguageProvider` (`ur-ar`), translated navigation and dashboard/list components, and `DocumentPrintView` with `printLocale="ur-ar"`. The capture harness provides fictional Urdu business data. Legacy labels are translated only by documented capture-local Vite transforms; these assets are localized showcase views, not evidence that every legacy product screen has complete Urdu coverage. All four final captures have separate `-urdu` asset names.
