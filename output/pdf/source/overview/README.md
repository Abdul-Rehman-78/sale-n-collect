# JadeedX ERP concise product overview

Two separate four-page A4 editions for prospective SME owners. The first three
pages explain the product, its everyday capabilities and reasons to choose it.
Copy stays short: 336 English words and 417 Urdu words, including section labels.
The layout uses the existing brand palette, rounded cards, simple icons and
large headings. It omits large screenshots and phone mockups on pages 1-3.
Page 2 uses six equal cards in a two-column grid, with aligned titles and body
text, followed by a single panel containing three numbered workflow steps.
English headings use initial capitals on every word. The green section labels
use 16 pt English / 20 pt Urdu text to give them clear prominence above the titles.
The audience heading uses 24 pt English / 30 pt Urdu text. The workflow's inner
grid has a uniform 10 pt inset, giving the green step equal outer edge spacing.
Audience cards use the bundled Lucide Briefcase Business, Calculator and Package
icons as vectors, with consistent stroke weight and centered 36 pt badges.
Audience titles and descriptions form a tighter, vertically centered text group.
Original icon data and the ISC license are included under `icons/`.
Feature cards use the matching Lucide Files, File Check, Shopping Cart, Scan Text,
Contact Round and Chart No Axes Combined icons at the same 22 pt size and stroke.

## Outputs

- `../../jadeedx-erp-product-overview.pdf`
- `../../jadeedx-erp-product-overview-urdu.pdf`

The fourth page is copied directly from the corresponding original showcase,
including the demo, WhatsApp, email and website links. The existing showcases
and their generation sources are not modified.

## Editable sources

- `content-en.json` and `content-urdu.json`: concise copy with matching structure.
- `build_overview.py`: ReportLab layout, Urdu shaping and pypdf page assembly.
- `review_overview.py`: rendering, structural checks and preservation validation.
- `layout-en.json` and `layout-urdu.json`: rendered text and glyph bounds.
- `validation.json`: latest export and final-page comparison results.

Dependencies: ReportLab, Pillow, pypdf, arabic-reshaper 3.0.1, python-bidi 0.6.11
and Poppler's `pdftoppm`. The builder uses the repository's existing local Urdu
dependencies under `tmp/pdfs/jadeedx-urdu-deps` if available; otherwise install
the dependencies in your Python environment. No ERP server, database or network
access is required to build or check the files once dependencies are installed.

Run from any directory:

```sh
python3 /absolute/path/to/output/pdf/source/overview/build_overview.py
python3 /absolute/path/to/output/pdf/source/overview/review_overview.py
```

Preview images, contact sheets and phone-width images are written under
`../../preview/overview/` and `../../preview-urdu/overview/`. After inspecting
the latest images, rerun the review script with `--visual-reviewed` to record
the manual check.

The validator checks four A4 pages, file sizes below 5 MB, embedded fonts,
selectable English text, logical Unicode spans for Urdu, text bounds, ink
overlaps and aligned feature/workflow baselines. It compares the fourth-page
content stream, text, links and link
rectangles with the original, then requires pixel-identical rendering at
130 dpi. SHA-256 checks ensure the original showcases remain untouched.

The original final-page header and positioning remain intact even where they
differ from the first three overview pages. They are intentionally not restyled.

## Content boundaries

Claims follow `../claims.md` and the existing showcase copy. The annual starting
price remains the user-supplied Rs 34,999/year. No savings percentages, customer
adoption claims, guaranteed FBR acceptance or unfinished accounting/reporting
modules are introduced. FBR setup, review of extracted paperwork and configured
message delivery remain clear. Custom development is identified separately.
