"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  Banknote,
  Check,
  CircleCheck,
  ChevronRight,
  FileText,
  Mail,
  Grip,
  Menu,
  MessageSquareText,
  ReceiptText,
  Send,
  ShieldCheck,
  Smartphone,
  Sparkles,
  X,
  type LucideIcon,
} from "lucide-react";
import { AiShowcase } from "@/components/landing/ai-showcase";
import { FlowShowcase } from "@/components/landing/flow-showcase";
import {
  APPROVALS,
  AVATARS,
  DELIVERY_LOG,
  DEMO_IRN,
  EMAIL_PROVIDERS,
  FBR_POINTS,
  LANDING_ASSETS as A,
  LANDING_DEMO_HREF,
  LANDING_EMAIL,
  LANDING_WHATSAPP_DISPLAY,
  LANDING_WHATSAPP_HREF,
  MODULES,
  NAV_LINKS,
  WA_TABS,
  type WaTabId,
} from "@/components/landing/landing-content";

const FBR_ICONS: LucideIcon[] = [Check, FileText, ShieldCheck, ReceiptText];

function WhatsAppLogo({ className }: { className?: string }) {
  return (
    <Image src={A.whatsapp} alt="" width={28} height={28} className={className} />
  );
}

function Ticks({ items }: { items: readonly string[] }) {
  return (
    <ul className="jx-ticks">
      {items.map((item) => (
        <li key={item}>
          <Check aria-hidden />
          {item}
        </li>
      ))}
    </ul>
  );
}

function Brand({ size = "nav" }: { size?: "nav" | "foot" }) {
  const px = size === "nav" ? 34 : 40;
  return (
    <>
      <Image src={A.logo} alt="" width={px} height={px} className="jx-brand-mark" priority={size === "nav"} />
      <span className="jx-brand-name">
        JadeedX <span>ERP</span>
      </span>
    </>
  );
}

function PdfChip({ name, meta }: { name: string; meta: string }) {
  return (
    <div className="jx-pdf">
      <Image src={A.pdf} alt="" width={30} height={36} className="jx-pdf-ico" />
      <div>
        <b>{name}</b>
        <span>{meta}</span>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ hooks */

/** Adds `is-in` to `.jx-reveal` elements as they enter the viewport. */
function useReveal(rootRef: React.RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const targets = root.querySelectorAll<HTMLElement>(".jx-reveal");
    if (!("IntersectionObserver" in window)) {
      targets.forEach((el) => el.classList.add("is-in"));
      return;
    }
    root.classList.add("jx-js");
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-in");
            io.unobserve(entry.target);
          }
        }
      },
      { rootMargin: "0px 0px -12% 0px", threshold: 0.08 },
    );
    targets.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [rootRef]);
}

/* ------------------------------------------------------------------ sections */

/** Read the surface beneath a transparent bar, including panels within a section. */
function isDarkSurfaceAt(x: number, y: number) {
  let surface = document.elementsFromPoint(x, y)
    .find((el) => !el.closest(".jx-nav-bar, .jx-sticky, .jx-drawer"));
  while (surface) {
    const rgba = getComputedStyle(surface).backgroundColor.match(/[\d.]+/g)?.map(Number);
    if (rgba && (rgba[3] ?? 1) > 0.5) {
      return (rgba[0] * 0.2126 + rgba[1] * 0.7152 + rgba[2] * 0.0722) < 128;
    }
    surface = surface.parentElement ?? undefined;
  }
  return false;
}

/** Shared direction threshold and surface colors for the top and bottom bars. */
function useLandingScrollBar(
  barRef: React.RefObject<HTMLDivElement | null>,
  edge: "top" | "bottom",
  keepVisible = false,
) {
  const [position, setPosition] = useState({ sticky: false, hidden: false, dark: true });
  useEffect(() => {
    const hero = barRef.current?.closest(".jx")?.querySelector(".jx-hero");
    if (!hero) return;

    let heroBottom = 0;
    let lastY = Math.max(0, window.scrollY);
    let directionStart = lastY;
    let lastDirection = 0;
    let wasSticky = false;
    let isHidden = false;
    let frame = 0;

    const update = () => {
      const y = Math.max(0, window.scrollY);
      const isSticky = y >= heroBottom;
      const direction = Math.sign(y - lastY);
      if (direction && direction !== lastDirection) {
        directionStart = lastY;
        lastDirection = direction;
      }

      if (!isSticky) {
        isHidden = false;
      } else if (!wasSticky) {
        // Enter above the viewport when scrolling down, without flashing the bar.
        isHidden = direction > 0;
      } else if (Math.abs(y - directionStart) >= 12) {
        isHidden = direction > 0;
        directionStart = y;
      }

      if (keepVisible || barRef.current?.contains(document.activeElement)) isHidden = false;
      const barHeight = barRef.current?.offsetHeight || 76;
      const sampleY = edge === "top" ? barHeight / 2 : window.innerHeight - barHeight / 2;
      const isDark = !isSticky || isDarkSurfaceAt(window.innerWidth / 2, sampleY);
      if (isSticky) {
        barRef.current?.querySelectorAll<HTMLElement>(".jx-brand, .jx-nav-links a, .jx-btn--ghost, .jx-burger").forEach((item) => {
          const rect = item.getBoundingClientRect();
          if (!rect.width) return;
          item.dataset.tone = isDarkSurfaceAt(rect.left + rect.width / 2, sampleY) ? "dark" : "light";
        });
      }
      setPosition((prev) => prev.sticky === isSticky && prev.hidden === isHidden && prev.dark === isDark
        ? prev
        : { sticky: isSticky, hidden: isHidden, dark: isDark });
      wasSticky = isSticky;
      lastY = y;
    };
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    };
    const measure = () => {
      heroBottom = hero.getBoundingClientRect().bottom + window.scrollY;
      onScroll();
    };

    const observer = new ResizeObserver(measure);
    observer.observe(hero);
    if (barRef.current) observer.observe(barRef.current);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", measure);
    measure();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", measure);
    };
  }, [barRef, edge, keepVisible]);

  const reveal = () => setPosition((prev) => ({ ...prev, hidden: false }));
  return { ...position, reveal };
}

function Header() {
  const [open, setOpen] = useState(false);
  const barRef = useRef<HTMLDivElement>(null);
  const { sticky, hidden, dark, reveal } = useLandingScrollBar(barRef, "top", open);

  useEffect(() => {
    const bar = barRef.current;
    if (!sticky || !bar) return;
    // Settle the fixed position before enabling slide transitions.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => { bar.dataset.animate = "true"; });
    });
    return () => {
      cancelAnimationFrame(frame);
      delete bar.dataset.animate;
    };
  }, [sticky]);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <>
      <div className="jx-nav-slot">
        <div
          className="jx-nav-bar"
          ref={barRef}
          data-sticky={sticky}
          data-hidden={sticky && hidden && !open}
          data-tone={dark ? "dark" : "light"}
          inert={sticky && hidden && !open}
          onFocusCapture={reveal}
        >
          <nav className="jx-nav jx-wrap" aria-label="Main">
            <Link href="/" className="jx-brand" aria-label="JadeedX ERP home">
              <Brand />
            </Link>
            <div className="jx-nav-links">
              {NAV_LINKS.map((l) => (
                <a key={l.href} href={l.href}>
                  {l.label}
                </a>
              ))}
            </div>
            <div className="jx-nav-actions">
              <Link className="jx-btn jx-btn--ghost" href="/login">
                Sign in
              </Link>
              <a className="jx-btn jx-btn--accent" href={LANDING_DEMO_HREF} target="_blank" rel="noopener noreferrer">
                Book a demo
              </a>
            </div>
            <button
              type="button"
              className="jx-burger"
              aria-label="Open menu"
              aria-expanded={open}
              aria-controls="jx-drawer"
              onClick={() => setOpen(true)}
            >
              <Menu className="jx-ico" aria-hidden />
            </button>
          </nav>
        </div>
      </div>

      {open ? (
        <div id="jx-drawer" className="jx-drawer" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="jx-drawer-head">
            <Link href="/" className="jx-brand" onClick={() => setOpen(false)}>
              <Brand />
            </Link>
            <button type="button" className="jx-burger" aria-label="Close menu" onClick={() => setOpen(false)} autoFocus>
              <X className="jx-ico" aria-hidden />
            </button>
          </div>
          <nav aria-label="Sections">
            {NAV_LINKS.map((l) => (
              <a key={l.href} href={l.href} onClick={() => setOpen(false)}>
                {l.label}
                <ChevronRight className="jx-ico" aria-hidden />
              </a>
            ))}
          </nav>
          <div className="jx-drawer-cta">
            <a className="jx-btn jx-btn--accent" href={LANDING_DEMO_HREF} target="_blank" rel="noopener noreferrer">
              Book a demo
            </a>
            <Link className="jx-btn jx-btn--ghost" href="/login">
              Sign in
            </Link>
          </div>
        </div>
      ) : null}
    </>
  );
}

function Hero() {
  return (
    <header className="jx-hero">
      <div className="jx-hero-grid" aria-hidden />
      <Header />
      <div className="jx-wrap" style={{ position: "relative" }}>
        <div className="jx-hero-top">
          <div>
            <h1 className="jx-disp jx-h1">
              <span>Invoice.</span>
              <span>Fiscalize.</span>
              <span>Get Paid.</span>
            </h1>
          </div>
        </div>

        <div className="jx-stage">
          <div className="jx-window">
            <div className="jx-window-bar" aria-hidden>
              <i />
              <i />
              <i />
            </div>
            <Image
              src="/marketing/hero-collections-dashboard.jpg"
              alt="JadeedX ERP Collections dashboard with cash collected, outstanding and overdue, collection trend, receivables ageing and WhatsApp delivery"
              width={2400}
              height={1340}
              priority
              sizes="(max-width: 760px) 100vw, 1040px"
            />
          </div>
        </div>

        <div className="jx-trust" aria-label="Connected services">
          <div className="jx-trust-g">
            <span className="jx-logo-tile">
              <Image src={A.fbr} alt="" width={26} height={26} style={{ width: 26, height: 26, borderRadius: 4 }} />
            </span>
            FBR Digital Invoicing
          </div>
          <i className="jx-trust-sep" aria-hidden />
          <div className="jx-trust-g">
            <span className="jx-logo-tile">
              <WhatsAppLogo className="jx-trust-whatsapp-logo" />
            </span>
            WhatsApp Business
          </div>
          <i className="jx-trust-sep" aria-hidden />
          <div className="jx-trust-g">
            {[
              [A.gmail, "Gmail"],
              [A.outlook, "Outlook"],
              [A.godaddy, "GoDaddy"],
              [A.hostinger, "Hostinger"],
            ].map(([src, alt]) => (
              <span key={alt} className="jx-logo-tile" title={alt}>
                <Image src={src} alt={alt} width={28} height={28} />
              </span>
            ))}
          </div>
          <i className="jx-trust-sep" aria-hidden />
          <div className="jx-trust-g">
            <span className="jx-logo-tile" title="OpenAI">
              <Image src={A.openai} alt="OpenAI" width={28} height={28} />
            </span>
            <span className="jx-logo-tile" title="Gemini">
              <Image src={A.gemini} alt="Gemini" width={28} height={28} />
            </span>
          </div>
        </div>
      </div>
    </header>
  );
}

function FlowSection() {
  return (
    <section className="jx-sec" id="flow" aria-labelledby="jx-flow-h">
      <div className="jx-wrap">
        <div className="jx-sec-head jx-sec-head--solo jx-reveal">
          <div>
            <h2 id="jx-flow-h" className="jx-disp jx-h2">
              <span className="jx-fl-line">One Invoice.</span>
              <span className="jx-fl-line">
                Every Step after It, <span className="jx-fl-mark">Handled.</span>
              </span>
            </h2>
          </div>
        </div>

        <div className="jx-reveal">
          <FlowShowcase />
        </div>
      </div>
    </section>
  );
}

function FbrSection() {
  return (
    <section className="jx-sec jx-sec--flush" id="fbr" aria-labelledby="jx-fbr-h">
      <div className="jx-wrap">
        <div className="jx-fbr">
          <div className="jx-reveal">
            <h2 id="jx-fbr-h" className="jx-disp jx-h2">
              Built on FBR,
              <br />
              Not Bolted On.
            </h2>
            <p className="jx-lede jx-fbr-lede">
              Every sale invoice is validated and posted to FBR from the screen you created it on.
            </p>
            <ul className="jx-fbr-list">
              {FBR_POINTS.map((p, i) => {
                const Icon = FBR_ICONS[i];
                return (
                  <li key={p.title}>
                    <span className="jx-fbr-ico">
                      <Icon aria-hidden />
                    </span>
                    <span className="jx-fbr-t">
                      {p.title}
                      <small>{p.body}</small>
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="jx-fbr-vis jx-reveal">
            <div className="jx-inv jx-card jx-lift">
              <Image
                src={A.invoice}
                alt="Printed tax invoice with seller and buyer details, line items, HS codes and totals"
                width={794}
                height={1123}
                sizes="(max-width: 760px) 100vw, 424px"
              />
            </div>
            <div className="jx-stamp jx-lift" aria-hidden>
              <div>
                <Image src={A.fbr} alt="" width={56} height={56} />
                <span className="jx-mono">FISCALIZED</span>
              </div>
            </div>
            <div className="jx-audit jx-lift jx-mono" aria-label="FBR audit trail sample">
              <div className="jx-audit-dim">FBR audit trail · SI-0024</div>
              <div>
                <span>validate</span>
                <span className="jx-audit-ok">200 · Valid</span>
              </div>
              <div>
                <span>post</span>
                <span className="jx-audit-ok">200 · Accepted</span>
              </div>
              <div>
                <span>irn</span>
                <span>{DEMO_IRN}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function PhoneChat({ tab }: { tab: WaTabId }) {
  if (tab === "invoice") {
    return (
      <>
        <div className="jx-bub">
          <PdfChip name="SI-0024_Crescent.pdf" meta="2 pages · 148 KB" />
          Document notice from <b>Atlas Trading</b>: invoice SI-0024 for Rs 118,000. Due date: 30 Nov 2026. Balance:
          Rs 118,000.
          <small>10:41</small>
          <span className="jx-wa-btn">View document</span>
        </div>
        <div className="jx-bub jx-bub--me" style={{ animationDelay: ".5s" }}>
          JazakAllah, received. Will clear by Friday.
          <small>10:44</small>
        </div>
      </>
    );
  }
  if (tab === "reminder") {
    return (
      <>
        <div className="jx-bub">
          Friendly reminder from <b>Atlas Trading</b>: invoice SI-0019 for Rs 59,000 was due on 10 Nov 2026.
          <small>09:00</small>
        </div>
        <div className="jx-bub" style={{ animationDelay: ".35s" }}>
          <PdfChip name="Statement_Nov.pdf" meta="2 invoices merged" />
          Final notice: Rs 177,000 is outstanding across 2 invoices. Please arrange payment this week.
          <small>09:00</small>
          <span className="jx-wa-btn">View document</span>
        </div>
        <div className="jx-bub jx-bub--me" style={{ animationDelay: ".8s" }}>
          Sending 59,000 today, rest on 1st.
          <small>11:15</small>
        </div>
      </>
    );
  }
  if (tab === "monthly") {
    return (
      <>
        <div className="jx-bub jx-bub--note">December billing run · 18 customers</div>
        <div className="jx-bub" style={{ animationDelay: ".3s" }}>
          <PdfChip name="INV-DEC-0412.pdf" meta="Monthly service" />
          Document notice from <b>Atlas Trading</b>: December invoice for Rs 35,000. Due date: 10 Dec 2026.
          <small>08:30</small>
          <span className="jx-wa-btn">View document</span>
        </div>
        <div className="jx-bub jx-bub--me" style={{ animationDelay: ".7s" }}>
          Paid via IBFT, sharing receipt.
          <small>12:02</small>
        </div>
      </>
    );
  }
  return (
    <div className="jx-bub jx-log--phone">
      <div className="jx-log-head">Delivery history · today</div>
      <DeliveryRows />
    </div>
  );
}

function DeliveryRows() {
  return (
    <>
      {DELIVERY_LOG.map((r) => (
        <div key={r.name} className="jx-log-row">
          <Image src={r.avatar} alt="" width={32} height={32} />
          <div style={{ minWidth: 0 }}>
            <b>{r.name}</b>
            <span className="jx-log-what">{r.what}</span>
          </div>
          <span className={`jx-st jx-st--${r.status}`}>{r.label}</span>
        </div>
      ))}
    </>
  );
}

function WhatsAppSection() {
  const [tab, setTab] = useState<WaTabId>("invoice");
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const active = WA_TABS.find((t) => t.id === tab) ?? WA_TABS[0];

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const i = WA_TABS.findIndex((t) => t.id === tab);
    const next = (i + (e.key === "ArrowRight" ? 1 : WA_TABS.length - 1)) % WA_TABS.length;
    setTab(WA_TABS[next].id);
    tabRefs.current[next]?.focus();
  };

  return (
    <section className="jx-sec jx-wa-sec" id="whatsapp" aria-labelledby="jx-wa-h">
      <div className="jx-wrap">
        <div className="jx-sec-head jx-reveal">
          <div>
            <h2 id="jx-wa-h" className="jx-disp jx-h2">
              WhatsApp That Works Your Receivables.
            </h2>
          </div>
        </div>

        <div className="jx-tabs" role="tablist" aria-label="WhatsApp automations" onKeyDown={onKeyDown}>
          {WA_TABS.map((t, i) => (
            <button
              key={t.id}
              ref={(el) => {
                tabRefs.current[i] = el;
              }}
              type="button"
              role="tab"
              id={`jx-tab-${t.id}`}
              aria-selected={tab === t.id}
              aria-controls="jx-wa-panel"
              tabIndex={tab === t.id ? 0 : -1}
              className="jx-tab"
              onClick={() => setTab(t.id)}
            >
              <span className="jx-tab-long">{t.label}</span>
              <span className="jx-tab-short" aria-hidden>
                {t.short}
              </span>
            </button>
          ))}
        </div>

        <div className="jx-wa" id="jx-wa-panel" role="tabpanel" aria-labelledby={`jx-tab-${tab}`}>
          <div className="jx-side jx-side--l">
            <div key={active.id} className="jx-panel">
              <h3>{active.title}</h3>
              <p>{active.body}</p>
              <Ticks items={active.points} />
            </div>
          </div>

          <div className="jx-phone-col">
            <div className="jx-phone">
              <div className="jx-screen">
                <div className="jx-wa-head">
                  <Image src={AVATARS.bilal} alt="" width={36} height={36} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <b>Atlas Trading</b>
                    <span>Business account</span>
                  </div>
                </div>
                <div className="jx-wa-body" key={tab} aria-live="polite">
                  <PhoneChat tab={tab} />
                </div>
              </div>
            </div>
          </div>

          <div className="jx-side jx-side--r">
            <div className={`jx-card jx-log${tab === "status" ? " jx-log--dup" : ""}`}>
              <DeliveryRows />
            </div>
            <div className="jx-acct">
              <WhatsAppLogo />
              <div>
                <b>Our number or yours.</b> Start on the JadeedX{" "}
                <span className="jx-acct-long">WhatsApp </span>line, or connect your own Meta Business account
                <span className="jx-acct-long"> so messages come from your brand</span>.
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function AiSection() {
  return (
    <section className="jx-sec jx-ai" id="ai" aria-labelledby="jx-ai-h">
      <div className="jx-wrap">
        <div className="jx-sec-head jx-reveal">
          <div>
            <h2 id="jx-ai-h" className="jx-disp jx-h2">
              Drafts the Reply. You Press Send.
            </h2>
          </div>
        </div>
        <AiShowcase />
      </div>
    </section>
  );
}

function EmailSection() {
  return (
    <section className="jx-sec" id="email" aria-labelledby="jx-mail-h">
      <div className="jx-wrap">
        <div className="jx-mail-head jx-reveal">
          <h2 id="jx-mail-h" className="jx-disp jx-h2">
            Send from Trusted Address
          </h2>
        </div>
        <div className="jx-mail">
          <div className="jx-reveal">
            <ul className="jx-card" style={{ listStyle: "none", padding: 0, margin: 0 }}>
              {EMAIL_PROVIDERS.map((p) => (
                <li key={p.name} className="jx-prov">
                  {p.logo ? (
                    <Image src={p.logo} alt="" width={44} height={44} className={`jx-prov-logo${p.name === "Yahoo Mail" ? " jx-prov-logo--rounded" : ""}`} />
                  ) : (
                    <Mail className="jx-prov-logo" aria-hidden />
                  )}
                  <div>
                    <b>{p.name}</b>
                    <span>{p.note}</span>
                  </div>
                  {p.connected ? (
                    <span className="jx-conn">
                      <i aria-hidden />
                      Connected
                    </span>
                  ) : (
                    <span className="jx-conn-tag">Supported</span>
                  )}
                </li>
              ))}
            </ul>
          </div>

          <div className="jx-email-wrap jx-reveal">
            <div className="jx-card jx-lift jx-email" aria-label="Example invoice email">
              <div className="jx-email-bar">
                <div className="jx-email-from">
                  <span className="jx-email-avatar" aria-hidden>AT</span>
                  <div>
                    <b>Atlas Trading</b>
                    <span>accounts@atlastrading.pk</span>
                  </div>
                </div>
                <span className="jx-email-verified">
                  <ShieldCheck aria-hidden />
                  Sent from your domain
                </span>
              </div>
              <div className="jx-email-subject">
                <span className="jx-email-kicker">Subject</span>
                <h3 className="jx-disp">PO 4471: Invoice SI-0024 from Atlas Trading</h3>
                <div className="jx-email-to">
                  <span className="jx-email-to-chip">
                    <span>To</span>
                    <Image src={AVATARS.omar} alt="" width={26} height={26} className="jx-email-recipient-avatar" />
                    finance@crescentretail.pk
                  </span>
                  <span className="jx-email-time">Today · 10:42</span>
                </div>
              </div>
              <div className="jx-email-b">
                <div className="jx-ai-tag">
                  <Sparkles aria-hidden />
                  Drafted with AI · edited by Ayesha
                </div>
                <p>Dear Crescent Retail team,</p>
                <p>
                  Please find attached invoice <b>SI-0024</b> against your PO 4471, for <b>Rs 118,000</b> including
                  sales tax. The invoice has been fiscalized with FBR; the QR code is on page 1.
                </p>
                <p>
                  Regards,
                  <br />
                  Ayesha Khan · Atlas Trading
                </p>
              </div>
              <div className="jx-email-att-wrap">
                <div className="jx-att">
                  <span className="jx-att-thumb">
                    <Image src={A.pdf} alt="" width={30} height={36} className="jx-pdf-ico" />
                  </span>
                  <div className="jx-att-info">
                    <b>SI-0024_Crescent.pdf</b>
                    <span className="jx-att-meta">
                      <span className="jx-att-size">148 KB</span>
                      <span className="jx-att-chip">
                        <Check aria-hidden />
                        FBR fiscalized · QR on page 1
                      </span>
                    </span>
                  </div>
                  <div className="jx-att-amt">
                    <b>Rs 118,000</b>
                    <span>incl. sales tax</span>
                  </div>
                </div>
              </div>
              <div className="jx-email-foot">
                <span className="jx-conn">
                  <i aria-hidden />
                  Delivered 10:42
                </span>
                <span className="jx-email-log">
                  <FileText aria-hidden />
                  Logged on <b>SI-0024</b>
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function ModulesSection() {
  return (
    <section className="jx-sec jx-mods-sec" aria-labelledby="jx-mods-h">
      <div className="jx-wrap">
        <div className="jx-sec-head jx-reveal">
          <div>
            <h2 id="jx-mods-h" className="jx-disp jx-h2">
              Full Business Operational Suite
            </h2>
          </div>
        </div>
        <ul className="jx-mods jx-reveal">
          {MODULES.map((m) => (
            <li key={m.n} className="jx-mod">
              <div className="jx-mod-n">{m.n}</div>
              <div>
                <h3>{m.name}</h3>
                <p>{m.body}</p>
              </div>
              <span className="jx-mod-tag">{m.tag}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

const HR_PILLS: { icon?: LucideIcon; logo?: string; label: string; body: string }[] = [
  { icon: Banknote, label: "Auto payroll", body: "Monthly salary runs, advances and overtime in one place" },
  { icon: CircleCheck, label: "One-tap approvals", body: "Approve leave, advances and petty cash from any phone" },
  { logo: "/branding/whatsapp-mono.svg", label: "Letters on WhatsApp", body: "Send salary slips and HR letters straight to staff" },
];

const HR_TINTS = ["#d0dfd5", "#e6e0f8", "#e9f0c4"];

function HrSection() {
  const [approved, setApproved] = useState<Record<string, boolean>>({});
  const left = APPROVALS.filter((a) => !approved[a.name]).length;
  return (
    <section className="jx-sec jx-hr" id="hr" aria-labelledby="jx-hr-h">
      <div className="jx-wrap">
        <div className="jx-hr-grid">
          <div className="jx-reveal jx-hr-copy">
            <h2 id="jx-hr-h" className="jx-disp jx-h2">
              Your People, Paid on Time.
            </h2>
            <p className="jx-lede">Payroll, advances and leave in one place. Approve from any phone.</p>
            <ul className="jx-hr-pills">
              {HR_PILLS.map(({ icon: Icon, logo, label, body }) => (
                <li key={label}>
                  <span className="jx-hr-pill-ico" aria-hidden>
                    {logo ? (
                      <span className="jx-hr-pill-logo" style={{ maskImage: `url(${logo})` }} />
                    ) : Icon ? (
                      <Icon />
                    ) : null}
                  </span>
                  <span className="jx-hr-pill-copy">
                    <b>{label}</b>
                    <small>{body}</small>
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <div className="jx-reveal jx-hr-stack">
            <div className="jx-hr-pay" aria-label="Example payroll summary">
              <div className="jx-hr-pay-top">
                <span>November payroll</span>
                <span className="jx-hr-paid">
                  <Check aria-hidden />
                  Paid 1 Dec
                </span>
              </div>
              <div className="jx-hr-pay-amt">Rs 2,184,000</div>
              <div className="jx-hr-dots" aria-hidden>
                {Array.from({ length: 24 }, (_, i) => (
                  <i key={i} />
                ))}
              </div>
              <span className="jx-hr-pay-foot">24 staff</span>
            </div>
            <div className="jx-card jx-appr" aria-label="Example approvals inbox">
              <div className="jx-appr-head">
                <b>Waiting for you</b>
                <span className="jx-chip" style={{ background: "#E6E0F8", color: "#2d2560" }}>
                  {left === 0 ? "All clear" : `${left} ${left === 1 ? "request" : "requests"}`}
                </span>
              </div>
              {APPROVALS.map((a, i) => (
                <div key={a.name} className="jx-appr-row">
                  <Image src={a.avatar} alt="" width={40} height={40} style={{ background: HR_TINTS[i % HR_TINTS.length] }} />
                  <div style={{ minWidth: 0 }}>
                    <b>{a.name}</b>
                    <span>{a.what}</span>
                  </div>
                  {approved[a.name] ? (
                    <span className="jx-mini jx-mini--done">
                      <Check aria-hidden />
                      Done
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="jx-mini jx-mini--go"
                      aria-label={`Approve ${a.name}`}
                      onClick={() => setApproved((prev) => ({ ...prev, [a.name]: true }))}
                    >
                      Approve
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

const MOBILE_FEATURES: { icon: LucideIcon; title: string; body: string }[] = [
  { icon: Smartphone, title: "Install it like an app", body: "Add JadeedX to your home screen. No app store needed." },
  { icon: Grip, title: "Number keypad where it matters", body: "Amounts, quantities and OTPs open the right keyboard." },
  { icon: Send, title: "Post to FBR on the go", body: "Review, post and share in under a minute." },
  { icon: MessageSquareText, title: "Assistant one tap away", body: "Ask about sales or dues from any screen." },
];

const MOBILE_SCREENS = [
  {
    id: "dashboard",
    label: "Dashboard",
    src: A.mobileDashboard,
    alt: "JadeedX ERP dashboard on a phone: monthly sales, FBR queue and a sales overview chart",
  },
  {
    id: "sales",
    label: "Sale invoice",
    src: A.mobileSales,
    alt: "JadeedX ERP sale invoice list on a phone: totals, filters and posted invoices",
  },
] as const;

function MobileFeature({ icon: Icon, title, body }: (typeof MOBILE_FEATURES)[number]) {
  return (
    <div className="jx-mob-feat">
      <span className="jx-mob-feat-ic" aria-hidden>
        <Icon strokeWidth={1.8} />
      </span>
      <b>{title}</b>
      <span>{body}</span>
    </div>
  );
}

function MobileSection() {
  const [screen, setScreen] = useState<(typeof MOBILE_SCREENS)[number]["id"]>("dashboard");
  const [install, keypad, fbr, assistant] = MOBILE_FEATURES;

  return (
    <section className="jx-sec jx-mob" aria-labelledby="jx-mob-h">
      <div className="jx-wrap">
        <div className="jx-mob-head jx-reveal">
          <h2 id="jx-mob-h" className="jx-disp jx-h2">
            The Office Fits in Your Pocket.
          </h2>
        </div>

        {/* Desktop and tablet: rising pair on a panel */}
        <div className="jx-mob-panel jx-reveal">
          <div className="jx-mob-glow" aria-hidden />
          <div className="jx-mob-col">
            <MobileFeature {...install} />
            <MobileFeature {...keypad} />
          </div>
          <div className="jx-mob-stage">
            <div className="jx-ph jx-ph--1">
              <Image src={MOBILE_SCREENS[0].src} alt={MOBILE_SCREENS[0].alt} width={390} height={844} sizes="310px" />
            </div>
            <div className="jx-ph jx-ph--2">
              <Image src={MOBILE_SCREENS[1].src} alt={MOBILE_SCREENS[1].alt} width={390} height={844} sizes="310px" />
            </div>
          </div>
          <div className="jx-mob-col jx-mob-col--r">
            <MobileFeature {...fbr} />
            <MobileFeature {...assistant} />
          </div>
        </div>

        {/* Phones: one phone with a screen toggle */}
        <div className="jx-mob-m jx-reveal">
          <div className="jx-mob-tabs" role="group" aria-label="Choose a screen">
            {MOBILE_SCREENS.map((s) => (
              <button key={s.id} type="button" className="jx-mob-tab" aria-pressed={screen === s.id} onClick={() => setScreen(s.id)}>
                {s.label}
              </button>
            ))}
          </div>
          <div className="jx-mob-device">
            <div className="jx-mob-screen">
              {MOBILE_SCREENS.map((s) => (
                <Image key={s.id} src={s.src} alt={s.alt} width={390} height={844} sizes="260px" data-on={screen === s.id} />
              ))}
            </div>
          </div>
          <div className="jx-mob-feat4">
            {[install, fbr, keypad, assistant].map((f) => (
              <div key={f.title}>
                <b>{f.title}</b>
                <span>{f.body}</span>
              </div>
            ))}
          </div>
        </div>

        <ul className="jx-langs jx-reveal" aria-label="Languages">
          <li>English</li>
          <li>Roman Urdu</li>
          <li lang="ur" dir="rtl">
            اردو
          </li>
        </ul>
      </div>
    </section>
  );
}

function WhatsAppGlyph() {
  return (
    <span className="jx-foot-whatsapp-logo" aria-hidden />
  );
}

function FootNavLink({ href, children, external }: { href: string; children: React.ReactNode; external?: boolean }) {
  const arrow = <ArrowUpRight className="jx-fl-arr" aria-hidden strokeWidth={2} />;
  if (href.startsWith("#") || external) {
    return (
      <a className="jx-fl" href={href} {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
        {children}
        {arrow}
      </a>
    );
  }
  return (
    <Link className="jx-fl" href={href}>
      {children}
      {arrow}
    </Link>
  );
}

function Footer() {
  return (
    <footer className="jx-foot">
      <div className="jx-foot-cta-wrap" id="demo">
        <div className="jx-foot-cta">
          <svg className="jx-foot-rings" aria-hidden viewBox="0 0 560 560" fill="none">
            <circle cx="280" cy="280" r="96" stroke="#0a1814" strokeOpacity="0.14" />
            <circle cx="280" cy="280" r="160" stroke="#0a1814" strokeOpacity="0.11" />
            <circle cx="280" cy="280" r="224" stroke="#0a1814" strokeOpacity="0.08" />
            <circle cx="280" cy="280" r="278" stroke="#0a1814" strokeOpacity="0.06" />
          </svg>
          <div className="jx-foot-cta-copy">
            <h2>One workspace for FBR invoicing, billing and payroll.</h2>
            <p>See fiscalization, WhatsApp reminders and the AI assistant working on your own invoices.</p>
          </div>
          <div className="jx-foot-cta-btns">
            <a className="jx-foot-btn jx-foot-btn--dark" href={LANDING_DEMO_HREF} target="_blank" rel="noopener noreferrer">
              Book a demo
              <ArrowRight aria-hidden strokeWidth={2} />
            </a>
            <a className="jx-foot-btn jx-foot-btn--line" href={LANDING_WHATSAPP_HREF} target="_blank" rel="noopener noreferrer">
              Chat on WhatsApp
            </a>
          </div>
        </div>
      </div>

      <div className="jx-foot-main">
        <div className="jx-foot-dots" aria-hidden />
        <div className="jx-foot-glow" aria-hidden />
        <div className="jx-foot-inner">
          <div className="jx-foot-top">
            <div className="jx-foot-brand">
              <Link href="/" className="jx-brand" aria-label="JadeedX ERP home">
                <Brand size="foot" />
              </Link>
              <div className="jx-foot-contact">
                <a className="jx-foot-chip" href={`mailto:${LANDING_EMAIL}`}>
                  <Mail aria-hidden strokeWidth={1.8} />
                  {LANDING_EMAIL}
                </a>
                <a className="jx-foot-chip" href={LANDING_WHATSAPP_HREF} target="_blank" rel="noopener noreferrer">
                  <WhatsAppGlyph />
                  WhatsApp {LANDING_WHATSAPP_DISPLAY}
                </a>
              </div>
            </div>
            <div className="jx-foot-cols">
              <nav aria-labelledby="jx-f-product">
                <h2 id="jx-f-product">Product</h2>
                <ul>
                  <li><FootNavLink href="#fbr">FBR invoicing</FootNavLink></li>
                  <li><FootNavLink href="#whatsapp">WhatsApp billing</FootNavLink></li>
                  <li><FootNavLink href="#ai">AI assistant</FootNavLink></li>
                  <li><FootNavLink href="#email">Email sending</FootNavLink></li>
                  <li><FootNavLink href="#hr">HR &amp; payroll</FootNavLink></li>
                        </ul>
              </nav>
              <nav aria-labelledby="jx-f-int">
                <h2 id="jx-f-int">Integrations</h2>
                <ul>
                  <li><FootNavLink href="#fbr">FBR · PRAL</FootNavLink></li>
                  <li><FootNavLink href="#whatsapp">WhatsApp Business</FootNavLink></li>
                  <li><FootNavLink href="#email">Gmail &amp; Outlook</FootNavLink></li>
                  <li><FootNavLink href="#email">GoDaddy &amp; Hostinger</FootNavLink></li>
                  <li><FootNavLink href="#ai">OpenAI &amp; Gemini</FootNavLink></li>
                </ul>
              </nav>
              <nav aria-labelledby="jx-f-co">
                <h2 id="jx-f-co">Company</h2>
                <ul>
                  <li><FootNavLink href={LANDING_DEMO_HREF} external>Book a demo</FootNavLink></li>
                  <li><FootNavLink href="/login">Sign in</FootNavLink></li>
                  <li><FootNavLink href="/privacy">Privacy</FootNavLink></li>
                  <li><FootNavLink href="/terms">Terms</FootNavLink></li>
                </ul>
              </nav>
            </div>
          </div>

          <div className="jx-wordmark-box" aria-hidden>
            <p className="jx-wordmark">
              JadeedX <span>ERP</span>
            </p>
          </div>

          <div className="jx-foot-bot">
            <div className="jx-foot-bot-l">
              <span className="jx-foot-copy">© {new Date().getFullYear()} Jadeedx (PVT) Limited</span>
              <Link href="/privacy">Privacy</Link>
              <Link href="/terms">Terms</Link>
            </div>
            <div className="jx-foot-bot-r">
              <span className="jx-foot-made">Made for businesses filing with FBR in Pakistan</span>
              <button
                type="button"
                className="jx-foot-top-btn"
                aria-label="Back to top"
                onClick={() => {
                  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
                  window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
                }}
              >
                <ArrowUp aria-hidden strokeWidth={2} />
              </button>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}

/** Phone-only scroll-aware CTA; hides when the footer call-to-action is visible. */
function StickyCta() {
  const barRef = useRef<HTMLDivElement>(null);
  const { sticky, hidden: scrollingDown, dark, reveal } = useLandingScrollBar(barRef, "bottom");
  const [footerVisible, setFooterVisible] = useState(false);
  const hidden = !sticky || scrollingDown || footerVisible;
  useEffect(() => {
    const target = document.getElementById("demo");
    if (!target || !("IntersectionObserver" in window)) return;
    const io = new IntersectionObserver(([entry]) => setFooterVisible(entry.isIntersecting), { threshold: 0.2 });
    io.observe(target);
    return () => io.disconnect();
  }, []);
  return (
    <div className="jx-sticky-slot">
      <div className="jx-sticky" ref={barRef} data-hidden={hidden} data-tone={dark ? "dark" : "light"} inert={hidden} onFocusCapture={reveal}>
        <a className="jx-btn jx-btn--accent" href={LANDING_DEMO_HREF} target="_blank" rel="noopener noreferrer" tabIndex={hidden ? -1 : 0}>
          Book a demo
        </a>
        <Link className="jx-btn jx-btn--ghost" href="/login" tabIndex={hidden ? -1 : 0}>
          Sign in
        </Link>
      </div>
    </div>
  );
}

export function LandingPage() {
  const rootRef = useRef<HTMLDivElement>(null);
  useReveal(rootRef);

  return (
    <div ref={rootRef} className="jx" data-landing-root>
      <a href="#jx-main" className="jx-skip">
        Skip to content
      </a>
      <Hero />
      <main id="jx-main">
        <FlowSection />
        <FbrSection />
        <WhatsAppSection />
        <AiSection />
        <EmailSection />
        <ModulesSection />
        <HrSection />
        <MobileSection />
      </main>
      <Footer />
      <StickyCta />
    </div>
  );
}
