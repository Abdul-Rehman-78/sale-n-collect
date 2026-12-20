"use client";

import Image from "next/image";
import { Check, TrendingUp } from "lucide-react";
import { useAuthFlow } from "@/lib/i18n/use-auth-flow";

const LINE_FIGURES = [
  { key: "officeSupplies", qty: "10", amount: "25,000" },
  { key: "packaging", qty: "20", amount: "15,000" },
  { key: "delivery", qty: "1", amount: "5,000" },
] as const;

export const AUTH_LOGOS = {
  cube: "/branding/erp-cube-green-v1/jadeedx-erp-cube-green.svg",
  /** Transparent logo for dark/green backgrounds (same asset as the landing page). */
  cubeDark: "/branding/jadeedx-erp-logo-dark.svg",
  fbr: "/branding/fbr-digital-invoicing-transparent.png",
  /** Textured "FBR Approved" ink stamp, used as the sample invoice's fiscalization mark. */
  fbrStamp: "/branding/fbr-digital-invoicing-stamp-seal.png",
  whatsapp: "/branding/whatsapp.svg",
  /** Monochrome WhatsApp glyph for neutral buttons. */
  whatsappMono: "/branding/whatsapp-mono.svg",
  gmail: "/email-providers/gmail.svg",
  outlook: "/email-providers/outlook.svg",
  resend: "/email-providers/resend.svg",
  hostinger: "/email-providers/hostinger.svg",
} as const;

/** Provider logo in a round chip; used for the overlapping "sends through" stack. */
export function AuthProviderStack() {
  return (
    <span className="auth-provider-stack">
      <span className="auth-provider-dot">
        <Image src={AUTH_LOGOS.whatsapp} alt="WhatsApp" width={22} height={22} unoptimized />
      </span>
      <span className="auth-provider-dot">
        <Image src={AUTH_LOGOS.gmail} alt="Gmail" width={16} height={13} unoptimized />
      </span>
      <span className="auth-provider-dot">
        <Image src={AUTH_LOGOS.outlook} alt="Outlook" width={16} height={15} unoptimized />
      </span>
      <span className="auth-provider-dot">
        <Image src={AUTH_LOGOS.hostinger} alt="Hostinger" width={12} height={14} unoptimized />
      </span>
    </span>
  );
}

/**
 * Two floating chips shown in the phone header: FBR fiscalization and a WhatsApp send.
 * Decorative sample data; it never reads live invoices.
 */
export function AuthMobileChips() {
  const { copy } = useAuthFlow();
  return (
    <div className="auth-mobile-chips" aria-hidden="true">
      <div>
        <div className="auth-chip-fbr">
          <span className="auth-chip-logo">
            <Image src={AUTH_LOGOS.fbr} alt="" width={28} height={28} unoptimized />
          </span>
          <span>
            <strong>{copy.artwork.fiscalizedWithFbr}</strong>
            <small>SI-0024 · Rs 53,100</small>
          </span>
          <span className="auth-chip-check">
            <Check className="size-[11px]" strokeWidth={3.4} />
          </span>
        </div>
      </div>
      <div>
        <div className="auth-chip-wa">
          <Image src={AUTH_LOGOS.whatsapp} alt="" width={24} height={24} unoptimized />
          <span>
            <strong>{copy.artwork.mobileChipSent}</strong>
            <small>{copy.artwork.delivered} · PDF</small>
          </span>
          <svg width="15" height="11" viewBox="0 0 24 16" fill="none" stroke="#2b7bd6" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M1 8.5l4.5 4.5L14 4" />
            <path d="M10 11.5l1.5 1.5L21 3.5" />
          </svg>
        </div>
      </div>
    </div>
  );
}

/**
 * Desktop collage for the brand panel: a sample tax invoice, an FBR fiscalized chip,
 * a sales card and a WhatsApp delivery. Figures are fixed and add up
 * (45,000 + 18% sales tax 8,100 = 53,100); nothing here reads live data.
 */
export function AuthInvoiceArtwork() {
  const { copy, format } = useAuthFlow();
  const a = copy.artwork;
  return (
    <div className="auth-stage" role="img" aria-label={a.ariaLabel}>
      <div className="auth-stage-col auth-stage-main" aria-hidden="true">
        <div className="auth-invoice-card">
          <div className="auth-invoice-letterhead">
            <p className="auth-invoice-title">{a.taxInvoice}</p>
            <span className="auth-invoice-posted">{a.posted}</span>
          </div>
          <div className="auth-invoice-subhead">
            <p className="auth-invoice-no">
              SI-0024
              <span className="auth-invoice-sample">{a.sample}</span>
            </p>
            <p className="auth-invoice-date">18 Nov 2026</p>
          </div>

          <div className="auth-invoice-rule" />

          <div className="auth-invoice-party-row">
            <span className="auth-invoice-meta">{a.billedTo}</span>
            <p className="auth-invoice-party">{a.partyName}</p>
          </div>

          <div className="auth-invoice-table-wrap">
            <table className="auth-invoice-table">
              <thead>
                <tr>
                  <th>{a.descriptionLabel}</th>
                  <th className="auth-invoice-col-qty">{a.qtyLabel}</th>
                  <th className="auth-invoice-col-amount">{a.amountLabel}</th>
                </tr>
              </thead>
              <tbody>
                {LINE_FIGURES.map((line) => (
                  <tr key={line.key}>
                    <td>{a.items[line.key]}</td>
                    <td className="auth-invoice-col-qty">{line.qty}</td>
                    <td className="auth-invoice-col-amount">{line.amount}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <Image
              src={AUTH_LOGOS.fbrStamp}
              alt=""
              width={100}
              height={94}
              unoptimized
              className="auth-invoice-stamp"
            />
          </div>

          <div className="auth-invoice-bottom">
            <dl className="auth-invoice-totals">
              <div>
                <dt>{a.subtotal}</dt>
                <dd>45,000</dd>
              </div>
              <div>
                <dt>{a.salesTax}</dt>
                <dd>8,100</dd>
              </div>
              <div className="auth-invoice-grand">
                <dt>{a.totalPkr}</dt>
                <dd>53,100</dd>
              </div>
            </dl>

            <div className="auth-invoice-footer-row">
              <div className="auth-invoice-qr-block">
                <svg className="auth-invoice-qr" viewBox="0 0 25 25" shapeRendering="crispEdges" focusable="false">
                  <path
                    stroke="#131313"
                    d="M0 0.5h7m3 0h2m1 0h1m2 0h1m1 0h7M0 1.5h1m5 0h1m1 0h1m3 0h1m1 0h3m1 0h1m5 0h1M0 2.5h1m1 0h3m1 0h1m3 0h2m1 0h2m1 0h1m1 0h1m1 0h3m1 0h1M0 3.5h1m1 0h3m1 0h1m3 0h2m1 0h3m2 0h1m1 0h3m1 0h1M0 4.5h1m1 0h3m1 0h1m1 0h1m1 0h2m2 0h1m3 0h1m1 0h3m1 0h1M0 5.5h1m5 0h1m2 0h1m2 0h2m4 0h1m5 0h1M0 6.5h7m1 0h1m1 0h1m1 0h1m1 0h1m1 0h1m1 0h7M9 7.5h3m1 0h2m1 0h1M0 8.5h1m1 0h1m1 0h1m1 0h1m2 0h1m4 0h3m3 0h1m2 0h1M1 9.5h2m1 0h2m4 0h3m1 0h2m2 0h7M0 10.5h2m3 0h2m1 0h1m2 0h1m1 0h1m2 0h1m3 0h1m2 0h2M0 11.5h3m2 0h1m1 0h1m1 0h1m1 0h1m3 0h1m1 0h1m1 0h1m1 0h1m1 0h2M1 12.5h1m1 0h1m2 0h2m1 0h2m1 0h1m2 0h2m1 0h1m1 0h1m1 0h2M3 13.5h1m4 0h6m1 0h1m1 0h3m1 0h1m1 0h2M0 14.5h1m1 0h2m1 0h2m2 0h4m1 0h1m1 0h2m2 0h1m1 0h2M1 15.5h1m1 0h3m2 0h1m3 0h4m4 0h3m1 0h1M0 16.5h1m1 0h1m1 0h3m3 0h2m2 0h1m1 0h5m1 0h2M8 17.5h4m2 0h3m3 0h1m2 0h1M0 18.5h7m2 0h2m2 0h1m2 0h1m1 0h1m1 0h1m2 0h1M0 19.5h1m5 0h1m2 0h1m1 0h1m3 0h2m3 0h1m1 0h3M0 20.5h1m1 0h3m1 0h1m1 0h2m2 0h1m3 0h5M0 21.5h1m1 0h3m1 0h1m2 0h1m1 0h3m1 0h1m3 0h1m1 0h3M0 22.5h1m1 0h3m1 0h1m1 0h1m1 0h3m1 0h1m1 0h2m2 0h1m1 0h1m1 0h1M0 23.5h1m5 0h1m2 0h1m2 0h3m2 0h1m1 0h2m2 0h2M0 24.5h7m1 0h2m1 0h1m2 0h4m3 0h2m1 0h1"
                  />
                </svg>
                <p className="auth-invoice-qr-caption">
                  <strong>{a.scanToVerify}</strong>
                  {a.fbrReference}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="auth-stage-col auth-stage-side" aria-hidden="true">
        <div className="auth-sales-card">
          <div className="auth-sales-head">
            <p className="auth-sales-label">{a.salesThisMonth}</p>
            <span className="auth-sales-pill">
              <TrendingUp className="size-3" strokeWidth={2.6} aria-hidden="true" />
              +18%
            </span>
          </div>
          <p className="auth-sales-value">Rs 4.2M</p>
          <div className="auth-sales-chart">
            <svg viewBox="0 0 260 68" preserveAspectRatio="none" className="auth-sales-spark" focusable="false">
              <defs>
                <linearGradient id="auth-sales-area" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#274b3f" stopOpacity="0.26" />
                  <stop offset="100%" stopColor="#274b3f" stopOpacity="0" />
                </linearGradient>
              </defs>
              <line x1="0" y1="12" x2="260" y2="12" stroke="rgb(39 75 63 / 14%)" strokeWidth="1" strokeDasharray="2.5 3" />
              <line x1="0" y1="37" x2="260" y2="37" stroke="rgb(39 75 63 / 14%)" strokeWidth="1" strokeDasharray="2.5 3" />
              <line x1="0" y1="62" x2="260" y2="62" stroke="rgb(39 75 63 / 20%)" strokeWidth="1" />
              <g fill="rgb(39 75 63 / 12%)">
                <rect x="2" y="46" width="11" height="16" rx="2.5" />
                <rect x="21" y="41" width="11" height="21" rx="2.5" />
                <rect x="40" y="48" width="11" height="14" rx="2.5" />
                <rect x="59" y="42" width="11" height="20" rx="2.5" />
                <rect x="78" y="35" width="11" height="27" rx="2.5" />
                <rect x="97" y="39" width="11" height="23" rx="2.5" />
                <rect x="116" y="30" width="11" height="32" rx="2.5" />
                <rect x="135" y="32" width="11" height="30" rx="2.5" />
                <rect x="154" y="27" width="11" height="35" rx="2.5" />
                <rect x="173" y="23" width="11" height="39" rx="2.5" />
                <rect x="192" y="25" width="11" height="37" rx="2.5" />
                <rect x="211" y="19" width="11" height="43" rx="2.5" />
                <rect x="230" y="22" width="11" height="40" rx="2.5" />
                <rect x="249" y="14" width="11" height="48" rx="2.5" fill="rgb(39 75 63 / 24%)" />
              </g>
              <path
                d="M6 56 C 18 56, 29 52, 41 52 C 53 52, 63 54, 75 53 C 87 52, 96 46, 108 44 C 120 42, 132 39, 144 39 C 156 39, 169 42, 181 40 C 193 38, 206 32, 218 29 C 230 26, 242 24, 254 22"
                fill="none"
                stroke="rgb(39 75 63 / 32%)"
                strokeWidth="1.2"
                strokeDasharray="3 3"
              />
              <path
                d="M6 52 C 18 52, 29 45, 41 45 C 53 45, 63 48, 75 48 C 87 48, 96 35, 108 35 C 120 35, 132 26, 144 26 C 156 26, 169 29, 181 29 C 193 29, 206 17, 218 17 C 230 17, 242 9, 254 9 L 254 62 L 6 62 Z"
                fill="url(#auth-sales-area)"
              />
              <path
                d="M6 52 C 18 52, 29 45, 41 45 C 53 45, 63 48, 75 48 C 87 48, 96 35, 108 35 C 120 35, 132 26, 144 26 C 156 26, 169 29, 181 29 C 193 29, 206 17, 218 17 C 230 17, 242 9, 254 9"
                fill="none"
                stroke="#274b3f"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="108" cy="35" r="2.2" fill="#274b3f" />
              <circle cx="181" cy="29" r="2.2" fill="#274b3f" />
              <circle cx="254" cy="9" r="5.5" fill="rgb(39 75 63 / 18%)" />
              <circle cx="254" cy="9" r="3" fill="#274b3f" stroke="#d9edbf" strokeWidth="1.5" />
            </svg>
            <div className="auth-sales-axis" dir="ltr">
              <span>01</span>
              <span>08</span>
              <span>15</span>
              <span>22</span>
              <span>30</span>
            </div>
          </div>
        </div>

        <div className="auth-wa-card">
          <div className="auth-wa-head">
            <span className="auth-wa-avatar">
              <Image src={AUTH_LOGOS.whatsappMono} alt="" width={26} height={26} unoptimized />
            </span>
            <span className="auth-wa-title">
              <strong>Amekit Sales and Collect</strong>
              <svg className="auth-wa-verified" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M20.45 15.5 A 4.1 4.1 0 0 1 15.5 20.45 A 4.1 4.1 0 0 1 8.5 20.45 A 4.1 4.1 0 0 1 3.55 15.5 A 4.1 4.1 0 0 1 3.55 8.5 A 4.1 4.1 0 0 1 8.5 3.55 A 4.1 4.1 0 0 1 15.5 3.55 A 4.1 4.1 0 0 1 20.45 8.5 A 4.1 4.1 0 0 1 20.45 15.5 Z" />
                <path d="M8.5 12.2l2.3 2.3 4.8-4.8" fill="none" stroke="#fff" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
          </div>
          <div className="auth-wa-canvas">
            <div className="auth-wa-bubble">
              <div className="auth-wa-file">
                <i>PDF</i>
                <span className="auth-wa-file-info">
                  <strong>SI-0024_AlNoor.pdf</strong>
                  <small>1 page · 148 KB</small>
                </span>
              </div>
              <p className="auth-wa-caption">
                {format(a.invoiceAttached, { invoice: "SI-0024", amount: "Rs 53,100" })}
              </p>
              <span className="auth-wa-ticks">
                <span>{a.delivered}</span>
                <svg width="15" height="11" viewBox="0 0 24 16" fill="none" stroke="#007bfc" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M1 8.5l4.5 4.5L14 4" />
                  <path d="M10 11.5l1.5 1.5L21 3.5" />
                </svg>
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
