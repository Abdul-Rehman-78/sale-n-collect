# JadeedX ERP product showcase source

## Deliverables

- `../jadeedx-erp-product-showcase.pdf`: four-page A4 brochure with linked demo video.
- `../preview/page-1.png` through `page-4.png`: rendered page previews.
- `../preview/contact-sheet.jpg`: all four pages together.
- `content.json`: editable brochure copy.
- `contact-links.json`: shared demo video URL, WhatsApp number/link and contact email for both editions.
- `build_showcase.py`: editable ReportLab layout and vector graphics.
- `../assets/`: product captures, logo, generated illustration and embedded fonts.
- `claims.md`: internal implementation evidence and claim boundaries.
- `validation.json`: final export checks.
- `humanscope-audit.md`: scoped copy review, feature applicability and structural changes.

## Urdu edition

`../jadeedx-erp-product-showcase-urdu.pdf` is a separate four-page Urdu counterpart. `content-urdu.json` contains its editable translation, `build_showcase_urdu.py` handles Urdu shaping and the mirrored layout, and `../preview-urdu/` contains its page previews. Desktop dashboard, mobile dashboard, mobile sale-invoice list and invoice preview all use the Urdu interface with fictional Urdu demo data. Legacy English labels are translated only inside the capture harness; the ERP application source is unchanged.

Install the dependencies in `requirements-urdu.txt`, then run:

```sh
python3 -m pip install -r /absolute/path/to/output/pdf/source/requirements-urdu.txt
python3 /absolute/path/to/output/pdf/source/build_showcase_urdu.py
python3 /absolute/path/to/output/pdf/source/render_preview.py --urdu
python3 /absolute/path/to/output/pdf/source/validate_showcase_urdu.py
```

The Urdu builder reuses only geometry helper definitions, including the fourth-page card, from `build_showcase.py`; it does not run that file or overwrite the English PDF. It uses the bundled Noto Naskh Arabic font, Arabic reshaping and Unicode bidi ordering. Each Urdu line carries its logical Unicode in an ActualText span for compliant PDF copy/paste. Latin abbreviations and Western digits remain intact. No Urdu text is rasterized. `validation-urdu.json` records final checks.

## Demo video and contact page

Page 4 is a centered white card with a widescreen dashboard preview, vector play button, and separate WhatsApp and email rows. Labels are localized in the Urdu edition; phone numbers and email addresses stay LTR. The rows link to `https://wa.me/923392003691` and `mailto:support@erp.jadeedx.com`. The original three pages retain their support-email footers; page 4 has a website-only footer to avoid duplicate contact details.

The video button centers its label using the visible glyph bounds of the embedded font, including shaped Urdu glyphs. The WhatsApp mark is bundled in `../assets/whatsapp.svg` from [Simple Icons](https://github.com/simple-icons/simple-icons/blob/develop/icons/whatsapp.svg), under CC0, and is rendered as a vector using ReportLab's SVG path support.

The shared `contact-links.json` sets `demoVideoUrl` to the user-supplied YouTube URL, `https://youtu.be/aJ05oqcElac`. The full video preview and Watch demo video button in both editions open this URL. WhatsApp and email links are also active. The localized note below the button explains that the demo opens in the browser.

To change the video, update `demoVideoUrl`, rebuild both editions and run both render/validation commands. Setting it to `null` produces review copies with a localized coming-soon notice and no placeholder video link. No iframe or embedded video is used.

## Rebuild the PDF

Requires Python 3, ReportLab, Pillow and pypdf. Preview rendering also requires Poppler (`pdftoppm`). From any directory:

```sh
python3 /absolute/path/to/output/pdf/source/build_showcase.py
```

All assets are bundled. The PDF rebuild has no network, ERP-server or database dependency. Static Inter font weights are already included. `prepare_fonts.py` is optional and requires FontTools only when regenerating those weights from the variable source font.

## Product captures

The `capture/` harness imports the existing ERP React components and theme directly. It uses only fictional in-memory props and stubs every server action. It does not load `.env.local`, connect to Supabase, submit invoices or send messages.

From the ERP repository root:

```sh
node output/pdf/source/capture/server.mjs
```

The harness uses the project's installed Vite and Tailwind dependencies and binds to `127.0.0.1:4175`. Views are `/`, `/?view=sales`, `/?view=import`, `/?view=assistant`, and `/?view=invoice`. Existing captured assets can be reused without running this harness.

Capture reference: desktop dashboard 1280 x 900; mobile dashboard, review and assistant 390 x 844; invoice 794 x 1123 from the existing print component. The mobile review uses `/?view=import&matched=1` with the fictional vendor and catalog matches already selected, then scrolls to the line items. The assistant uses its FBR backlog suggestion and a fictional fixture answer. The brochure uses the invoice header, line table and totals as a crop.

The phone frames are editable vector graphics in `build_showcase.py`, surrounding actual responsive product captures. Page 1 shows the desktop dashboard without an overlay. Page 2 leads with AI extraction and the linked purchasing chain; the mobile dashboard and populated sale-invoice list occupy one smaller supporting panel. Handset width is 100 pt (formerly 153 pt), reducing the handset area by approximately 57%. The `/?view=sales` capture uses the real `SaleInvoiceList` component with 128 fictional posted invoices, 125 fiscalized, totaling PKR 2,480,000. The earlier import-review and assistant captures are retained as source assets but are not used in the final PDF. The fictional-data capture label is hidden at mobile width; the brochure captions identify the data as fictional.

All pages use a small text-only running header at 24 pt from the top, with no logo, divider or eyebrow text. Page titles start at 62 pt (formerly 114-115 pt). Page 3 groups the three invoice steps in one row, places HS detection and audit records beside the invoice preview, and separates print/delivery tools from the custom-solution CTA. Language options are grouped with the assistant on page 2.

The phone frames omit the top dynamic-island pill. The invoice capture includes the bundled demonstration QR SVG to the left of the FBR sticker, using a capture-only CSS order rule and a fictional QR payload. Pages 1-3 retain `jadeedx.com` and `support@erp.jadeedx.com` in their clickable footers; page 4 shows the website in its footer and the new contacts inside the card. The PDF has no page numbers. Page 1's three supporting features use equal-width icon labels aligned to the audience cards.

Page 3's final forest panel pairs the user-supplied annual starting price, `Rs 34,999/year`, with a separate custom-solution message. The preceding print/delivery row is moved upward to keep the panel readable within the same three A4 pages. No taxes, setup fees, service inclusions or other pricing terms are inferred. Price text is editable in `content.json`.

The invoice title and external caption have been removed. Its card is enlarged to 258 x 229 pt and the capture is cropped to its content margins, giving the invoice substantially more readable space. The QR and in-invoice `DEMO - NOT SUBMITTED` label remain visible.

The language card uses three equal-width white option chips with centered labels. The Urdu RTL note sits separately below; the redundant sentence counting the three options is removed.

## Illustration

Generated with the built-in imagegen tool. The final asset is `../assets/document-intelligence.png`; the exact prompt is in `imagegen-prompt.txt`. It is decorative artwork, not an invented product screen. Its transparent background is retained.

## Export checks

`validate_showcase.py` and `validate_showcase_urdu.py` check four pages, A4 dimensions, size, embedded fonts, selectable copy, required feature wording, contact links, video-link state and layout boundaries. Visual page review remains required after a layout or copy change. `render_preview.py` renders every page at 130 dpi with Poppler and creates the contact sheet and phone-width review images. Only pass `--visual-reviewed` to the validators after inspecting those images; otherwise their reports explicitly record manual review as pending.

The original three pages in each edition were compared pixel-for-pixel with the pre-change PDFs at 130 dpi. `page-preservation.json` records the six page hashes and comparison results.

### Urdu capture reproduction

Run the capture harness and use `?locale=ur-ar`, `?view=sales&locale=ur-ar`, and `?view=invoice&locale=ur-ar`. The locale is set before the real `LanguageProvider` mounts; invoice print receives `printLocale="ur-ar"`. Fictional party names, item descriptions and addresses are translated in the fixture. Vite capture-only transforms translate six legacy navigation entries, the admin label, pending status and date month; they do not change product source files. The official FBR logo and technical abbreviations remain intact. Desktop capture: 1280×900. Mobile captures: 390×844. Invoice: 900×1200 viewport, screenshot clip x=106,y=0,width=794,height=1123 (RTL positions the fixed-width sheet at the right). Urdu assets have separate `-urdu` filenames.

The Urdu brochure copy now uses short, everyday business Urdu: چیک کریں, معلومات نکالیں, آپس میں جوڑیں and اکاؤنٹس ٹیمیں. The existing Urdu product captures remain unchanged.
