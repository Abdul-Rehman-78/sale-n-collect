# Amekit Sales and Collect landing page — UI, UX, and motion

Public marketing page at `/` (logged-out visitors are rewritten to the welcome page; the URL stays `/`). Signed-in users see the ERP home dashboard instead.

This file describes the page as it is built: layout, copy (English), color, type, and every animation. Recreate the same sequence, spacing, and motion. English must stay pixel-identical. Roman Urdu stays LTR. Arabic-script Urdu sets `dir="rtl"` on the page while the marketing shell keeps a familiar structure.

Light theme only. No dark mode on this page.

---

## Page order

1. Skip link (“Skip to content” → `#main-content`)
2. Sticky floating header
3. Hero
4. Full-bleed bending marquee
5. FBR workflow (`#fbr`)
6. Exclusive features (`#product`)
7. Inventory and records (`#documents`) — not in the header nav
8. Mobile + AI assistant (`#assistant`)
9. Pricing (`#pricing`)
10. Footer

Content column is `max-width: 1120px`, centered, with `16px` side padding (`24px` from `768px`). Smooth scroll. Anchor targets use `scroll-margin-top: 7rem` so the sticky header does not cover headings.

---

## Tokens

| Token | Value | Use |
|---|---|---|
| Canvas | `#F1F0EC` | Page background |
| White | `#FFFFFF` | Cards, header shell |
| Forest | `#274B3F` | Brand, primary buttons, step numbers, assistant panel |
| On forest | `#F7FAF3` | Text on forest |
| Soft forest | `#D0DFD5` | Secondary text on forest |
| Ink | `#131313` | Headings and body |
| Muted | `#5E5E5A` | Supporting copy |
| Border | `#E7E5E0` | Hairlines |
| Lime | `#D9EDBF` | Third workflow step, assistant feature card |
| Lavender | `#DCD2FB` | Import feature card, business-nature card |
| Soft | `#F6F5F2` | Nav hover wash |

Cards use **24px** radius. Motion easing for UI transitions: `200ms` and `cubic-bezier(0.22, 1, 0.36, 1)`.

Type is Inter. The handwritten “before” invoice uses **Caveat** (500/600). Arabic-script Urdu uses **Noto Naskh Arabic**. Numbers stay Western digits (`0–9`) in every locale. Price is always `dir="ltr"`: `Rs 49,999`.

Headlines (hero and section titles): weight 600, `clamp(2.25rem, 6.2vw, 3.75rem)`, line-height `1.08`, letter-spacing `-0.035em`, `text-wrap: balance`. Body is 15px / 1.6, 16px from `768px`.

Primary CTA: forest fill, on-forest text, icon on the right (`ArrowUpRight` for demo, `ArrowDown` for explore). Secondary CTA: white, ink text, soft border. Focus ring: 2px forest, 2px offset.

---

## Motion system

Content is **visible before JavaScript**. Animations only start after the page adds `js-motion` on `<html>`. If `prefers-reduced-motion: reduce` is on, skip every timeline, marquee, typewriter, and loop; show the finished state.

### Load (GSAP, ease `power2.out`)

Hero headlines (`data-animate="hero-headline"`) rise from `y: 100%` with `opacity: 0` to rest. Duration `0.65s`, stagger `0.07s`. Each line sits in an `overflow: hidden` clip so the rise is a mask reveal.

Then the lead and dashboard (`hero-intro`, `hero-dashboard`) fade up from `y: 14` over `0.5s`, stagger `0.07s`, overlapping the headline by `0.12s`.

### Scroll (GSAP ScrollTrigger, once)

- `[data-animate="rise"]` — when the top hits **86%** of the viewport, fade up from `y: 16`, duration `0.5s`, stagger `0.07s`.
- `[data-animate="stagger"]` — same trigger on the group; children stagger `0.055s`.

Refresh ScrollTrigger after fonts load and after a language switch.

### Local loops

These run on their own timers and ignore the scroll reveal. Each one jumps to the completed frame when reduced motion is on.

---

## 1. Header

Sticky pill, `top: 16px` plus the safe-area inset, `z-index: 50`. Width is the container minus a little air (`calc(100% - 40px)`, max `1120px`). White shell, `28px` radius, min-height `76px`, shadow `0 6px 30px rgb(16 19 19 / 5%)`.

Three columns: brand | links | actions.

- **Brand** links to `/`. Documents icon (34px) plus **Amekit Sales and Collect** in forest, weight 800, 21px, tracking `-0.035em`.
- **Links** (center, desktop): Product `#product`, FBR workflow `#fbr`, AI assistant `#assistant`, Pricing `#pricing`. Muted 14px / 500. Hover and current: forest text on soft wash, `10px` radius, `200ms`.
- **Language** sits in the leading slot. Desktop: borderless dropdown, native labels **English**, **Roman Urdu**, **اردو**. Menu min-width `200px`. Arabic option uses Noto Naskh Arabic.
- **Actions:** Sign in → `/login` (quiet). **Book a demo** → `https://wa.me/923392003691` in a new tab (forest primary).

Below `md`, links collapse into a full menu. The drawer leads with “Choose your language” and three pressed-state buttons (English / Roman Urdu / اردو). Hamburger labels: “Open navigation” / “Close navigation”.

---

## 2. Hero

Centered. No command palette on this version.

| Piece | Copy |
|---|---|
| Eyebrow | `BUILT FOR PAKISTANI BUSINESSES` |
| Line 1 | Smarter Invoicing. |
| Line 2 | Connected Operations. |
| Lead | Sales, purchases and FBR invoicing. One connected workspace for your whole team. |
| Primary | Book a demo + arrow up-right |
| Secondary | Explore features + arrow down → `#product` |
| Reassurance | Check icon + “See the product with our team. Get help setting up.” |

Under the CTAs, a white 24px card (`p-3`, `p-4` from `md`) holds the locale dashboard screenshot (`dashboard` image, priority load). Caption under it, centered, muted, small:

> Sales, purchases and FBR activity in one view. Actual product interface with fictional demo data.

Hero vertical padding matches other sections: `48px` mobile, `64px` from `768px`.

---

## 3. Bending marquee

Full viewport width, directly under the hero. Forest band (`#274B3F`), on-forest text (`#F7FAF3`).

Items, separated by `✳`, looping left:

1. FBR digital invoicing
2. Mobile-optimized workspace
3. Sales invoices & quotations
4. Purchase import & GRN
5. Catalog & quick inventory
6. Insights & business reports
7. WhatsApp & email invoices
8. CSV catalog import

Geometry: panel height `132px`, bend `42`, depth `-160`, perspective `900`. Type: 20px, weight 600, letter-spacing `0.4`. Item gap `28`, row gap `16`, band padding `16`, mark sway `12`, speed `56`. **Pauses on hover.** Reduced motion: static, no scroll.

---

## 4. FBR workflow (`#fbr`)

Centered two-line title:

- From Invoice To FBR
- In Three Clear Steps.

Intro (max-width about `36rem`, muted):

> Once your company and FBR connection are set up, the daily invoicing workflow is simple.

Three cards in one row from `md` (stack on small screens), gap `16px`. White cards for steps 1 and 2. Step 3 is **lime**. Each card: `p-6`, 24px radius. Hover (motion-safe): lift `2px` and a soft shadow `0 12px 32px rgb(16 19 19 / 6%)`, `200ms`.

Step badge: `40px` rounded square, forest fill, on-forest number.

| Step | Title | Body |
|---|---|---|
| 1 | Create | Select a customer, add items or import CSV lines, and enter quantities and prices. Save a draft as you go. |
| 2 | Review | Check totals, taxes and HS codes. Open the print preview and confirm the invoice layout. |
| 3 | Post & submit | Post the invoice, then submit for FBR validation. Successful submission returns an FBR invoice number and QR code. |

Heading uses scroll **rise**. The three cards use **stagger**.

---

## 5. Exclusive features (`#product`)

Compact top padding (`28px` / `36px`). One centered title: **Exclusive features**. Heading rises on scroll.

### Desktop (`md` and up)

Four rows. Each row is two equal tiles, height **280px** (220px is the token below `md`; desktop rows use the stretched tile). Gap `24px` between rows, `16px` inside a row. Tiles clip overflow. Feature-card text is tight so five bullets fit:

- Eyebrow: 10px, weight 600, tracking `0.1em`
- Title: `clamp(1.0625rem, 2vw, 1.3125rem)`, weight 700, tracking `-0.03em`
- Lead: 13px / 500, muted
- Bullets: 12px / 500, 4px forest dot, gap `0.875rem`

Row pattern alternates visual then copy, then copy then visual.

**Row 1 — Before / after, then white card**

- Left: comparison slider. Labels **Before** | **After**. Before is a Caveat handwritten tax invoice: title “Tax Invoice”, `SI-___?`, `12 Oct`, `Customer ???`, `Steel bars × 12`, `Cement × 40 bags`, `Total ≈ ???`, `FBR # ?????`. After is the dashboard screenshot, clipped from the left by the divider. Handle is an `ArrowLeftRight` chip. **Auto-slide is off** on this page: the divider rests at 50% until the visitor drags or uses the range. Dragging stops any tween. A slow wire pulse (`2.8s`, ease-in-out, infinite) draws attention on the sketch. Reduced motion: no pulse.
- Right, white: eyebrow **Sales & FBR**, title **Dashboard & analysis**, lead “Sales, customers, and FBR backlog at a glance.”
  - KPI sparklines for invoices & FBR
  - Sales chart — daily to monthly
  - Alerts when fiscalization waits
  - Recent activity and top customers
  - Home period toggle — day, week, month

**Row 2 — Lavender card, then purchase-import demo**

- Left, lavender: eyebrow **Purchases & inventory**, title **Upload & import**, lead “Bills and master data in — no retyping.”
  - PDF import to draft PO, GRN, or PI
  - CSV for customers, vendors, items
  - Bulk inventory with optional stock
  - Review extracted lines before posting
  - Match vendors and items to catalog
- Right: looping **Purchase import** card.
  1. `0ms` — upload. Label “Uploading handwritten bill…”. File “Supplier bill”, “840 KB”. Progress starts at 12%. Handwritten bill enters (`700ms`, same ease as the page).
  2. `800ms` — extract. Label “Reading lines for inventory…”. A scan line loops `1.1s`. Progress hits 64% at `1200ms` and 88% at `1600ms`.
  3. `2000ms` — done at 100%. Extracted purchase invoice fades in: **PURCHASE INVOICE**, Inv no. `PI-2841`, Date `12-Mar-2026`, Supplier **Al-Noor Traders**. Lines appear `120ms` apart: Basmati 25kg `40 × 2,400 = 96,000`; Cooking oil 5L `24 × 1,850 = 44,400`; Tea 500g `60 × 760 = 45,600`. Grand total **PKR 186,400** `100ms` after the last line.
  4. Holds, then restarts about `2.8s` after the total.

**Row 3 — AI chat demo, then lime card**

- Left: **AI assistant for ERP**. Two turns, then it loops.
  - Turn 1 prompt: “Which invoices are still pending FBR?” Reply types out: “3 posted invoices are still waiting on FBR.” Lines: `SI-0042` / Acme Traders · PKR 310K, `SI-0048` / North Mills · PKR 286K. Metrics: `3` FBR pending, `842K` Open AR, `SI-0042` Oldest.
  - Turn 2 prompt: “Summarize this week's posted sales.” Reply: “Posted sales this week are PKR 1.24M.” Lines: Thursday / Strongest sales day, Acme Traders / Largest buyer. Metrics: `83%` Fiscalized, `18` Posted, `PKR 1.24M` Gross sales.
  - Timing: `500ms` pause, then stream at `14–18ms` per character. Hold `280ms` after the reply, metrics pop in (`320ms`, backwards stagger). Typing dots pulse `1.1s` while waiting; caret blinks `1s` steps during the stream. Next turn after roughly `500 + replyLength × 16 + 2400` ms.
- Right, lime: eyebrow **Insights**, title **AI assistant**, lead “Plain-language answers on sales and documents.”
  - Page-aware prompts
  - Grounded in your tenant data
  - Reports & narration in Insights
  - Ask from invoices, lists, and Insights
  - Export business analysis PDF or Excel

**Row 4 — White card, then email demo**

- Left, white: eyebrow **Document email**, title **Email invoices & docs**, lead “Send with ERP print PDFs — no copy-paste.”
  - Same layout as in-app invoice PDF
  - AI draft plus delivery status
  - WhatsApp when templates are on
  - Send from invoice review or document list
  - Per-invoice send log and status badge
- Right: **Invoice email**. To field cycles two recipients. Subject: `SI-0042 · Tax invoice from Amekit Sales and Collect`. Attachment: `SI-0042_Acme_Traders.pdf`.
  1. Compose, button “Send email”.
  2. `800ms` — sending. Button shows “Sending…”. A packet flies `0.85s` (`cubic-bezier(0.4, 0, 0.2, 1)`).
  3. `1650ms` — delivered. First recipient checks off; the next follows every `450ms`.
  4. Recipients: **Al-Noor Traders** (Vendor · purchase PI), **Acme Distributors** (Customer · sale invoice).
  5. Restarts `2s` after the last check.

Each bento and feature card also rises once when it enters the viewport.

### Mobile (under `md`)

Hide the bento grid. Show an accordion, one open at a time (`name="marketing-features"`). First item starts open. Summary row: icon, eyebrow + title, chevron. Body: lead plus the same five checks. Order: Dashboard (bar chart), Upload (file-up), AI assistant (sparkles), Email (mail).

---

## 6. Inventory and records (`#documents`)

Centered title, then a gap equal to the section padding (`48px` / `64px`) before the grid:

- Add inventory.
- Keep track of stocks and purchases.

Two columns from `md`, stacked on small screens. Gap `16px` / `24px`.

**Left — lavender card, full height.** Title **Business nature**. Intro: “Whether you make, import, distribute, or sell — Amekit Sales and Collect fits how Pakistani SMEs actually operate.”

Seven rows, one active at a time, advancing every **2.6s**:

| Icon | Label |
|---|---|
| Factory | Manufacturer |
| Ship | Importer |
| Globe | Exporter |
| Truck | Distributor |
| Package | Wholesaler |
| Store | Retailer |
| Briefcase | Service provider |

Active row: white fill, forest-tinted border, shadow `0 8px 24px rgb(39 75 63 / 8%)`, forest check in a forest box, forest icon and label. Inactive: `45%` white, empty check, muted icon. Color and shadow transition `300ms`. Footnote: “Same purchase import, catalog, sales invoicing, and FBR flows for every sector. Configure once per company.”

**Right — two stacked white cards.**

1. Kicker **Record keeping**. Title **Sales, purchases, and stock in one trail**. Body: “Posted documents, party masters, and catalog data stay linked so your team and auditors can follow what happened.” Six checks in two columns from `sm`, forest check icons:
   - Numbered sale & purchase documents
   - Customers, vendors & items with FBR fields
   - Catalog stock qty when you track inventory
   - PO → GRN → PI purchase chain
   - FBR validate & post audit on invoices
   - Email send log on shared documents
2. Title **Automatic HS code from item name**. Body: “FBR tariff lookup fills HS codes on sale invoices, purchases, and bulk inventory — edit anytime before post.” Then the auto-fill demo:
   - Types **Electric motor 5 HP** at about `28–44ms` per character, starting after `350ms`. Blinking caret (`1s` steps).
   - `400ms` after the name finishes: status “Looking up FBR tariff…” with a spinner.
   - `1000ms` later: status “Matched from FBR reference” and HS **8414.10.00** fills in `420ms`.
   - Restarts `2400ms` after the match (about `3800ms` from the end of typing).

All three cards rise on scroll.

---

## 7. Mobile assistant (`#assistant`)

One forest card, `p-5` / `p-8`, 24px radius, on-forest text. Everything centered.

Title:

- On your mobile phone
- with AI assistance to help you 24/7

Lead in soft forest, max-width `42rem`:

> The ERP assistant travels with you — page-aware answers from your live company data, not generic chat.

**Desktop:** three phones in a row, max about `200px` each, gap `32px`, labels under each in soft forest. They stagger in. Phones:

1. **Dashboard** — `mobile-dashboard` screenshot
2. **Sales + FBR** — `mobile-sales` screenshot
3. **AI assistant** — live chat inside the phone frame (same sample Q&A as the bento, sized for the device)

**Mobile:** a tablist (“Choose a mobile preview”) with the same three labels. Arrow keys move tabs (reversed in RTL). Home / End jump to the ends. One phone shows at a time. The assistant tab mounts the compact mobile chat.

Caption, centered, soft forest, small: “Product previews · fictional demo data”.

Screenshots swap with a `200ms` opacity fade when the locale changes.

---

## 8. Pricing (`#pricing`)

One card that rises on scroll. Two zones: intro and offer.

Intro:

- Eyebrow: Pricing
- Title: Your whole team. One connected workspace.
- Lead: All core features included. Let’s talk about your business and onboarding.
- Check: Sales · Purchases · FBR · Insights

Offer:

- “Starting from just”
- **Rs 49,999** (grouped thousands, LTR)
- “per user /year”
- Footnote: `* Price is per user, billed annually.`
- **Book a demo** (same WhatsApp link)

---

## 9. Footer

Contact block:

- Talk to the Amekit Sales and Collect team
- See the product, discuss your requirements and plan your onboarding.
- `support@erp.salesandcollect.com`
- `+92 339 200 3691`

Nav repeats Product, FBR workflow, AI assistant, Pricing.

Four circular icon buttons: WhatsApp (`wa.me/923392003691`), phone (`tel:+923392003691`), email (`mailto:support@erp.salesandcollect.com`), website (`https://salesandcollect.com`). WhatsApp uses the forest bubble mark. External links open in a new tab. Icon names are screen-reader only.

Bar: `© {year} Jadeedx (PVT) Limited` · salesandcollect.com · Privacy (`/privacy`) · Terms (`/terms`).

---

## Locales and assets

Language switch reloads marketing copy and the dashboard / phone screenshots for that locale. Persist the choice the same way as the ERP (`jadeedx-locale`). Header, hero, marquee, sections, bentos, and footer all read from the landing dictionary so Roman Urdu and اردو stay in sync with English.

Demo links never change: WhatsApp `923392003691`, email `support@erp.salesandcollect.com`, site `https://salesandcollect.com`. Price value is `49999`, formatted `en-US`.

Cookie note used by the public chrome (not a landing section): “Essential cookies only” — sign-in, language, and preference storage; no analytics cookies. Action: “Got it”.

---

## Animation checklist

| Moment | What moves | Timing |
|---|---|---|
| First paint | Headlines mask-rise, then lead and dashboard | 0.65s / 0.5s, stagger 0.07s, ease power2.out |
| Scroll | Section headings and cards rise 16px | Start at 86% viewport, once, 0.5s |
| Scroll groups | Workflow steps, desktop phones | Child stagger 0.055s |
| Marquee | Forest band scrolls left and bends | Speed 56, pause on hover |
| Workflow cards | Hover lift | 2px, 200ms |
| Before / after | Manual divider; sketch wire pulse | Pulse 2.8s; drag kills auto |
| Purchase import | Upload → scan → lines → total → loop | 0 / 0.8 / 2.0s, lines +120ms |
| AI bento | Type reply, metrics, next turn | ~16ms/char, hold 2.4s |
| Email bento | Send, fly, check recipients, loop | Send at 0.8s, fly 0.85s |
| Sectors | Active row advances | Every 2.6s, color 300ms |
| HS demo | Type name, lookup, fill code, loop | ~28ms/char, lookup 1s, fill 420ms |
| Language images | Crossfade | 200ms opacity |
| Reduced motion | All of the above | Finished frame, no loop |
