"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  BarChart3,
  CircleCheck,
  FileText,
  Mail,
  Send,
  ShieldCheck,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { DEMO_IRN, FLOW_STEPS, LANDING_ASSETS, type FlowIcon } from "@/components/landing/landing-content";

const STEP_ICONS: Record<FlowIcon, LucideIcon> = {
  create: FileText,
  validate: ShieldCheck,
  fiscalize: CircleCheck,
  deliver: Send,
  collect: Wallet,
  report: BarChart3,
};

/** Speed-up for the step choreography: each step plays in under a third of the original time. */
const SPEED = 3.35;

/** How long each step stays active before the showcase moves on. */
const STEP_MS = 5000 / SPEED;

const PILLS = ["Draft", "Validated", "Fiscalized", "Delivered", "Due in 7 days", "Paid"] as const;

const BARS = [34, 48, 41, 58, 52, 66, 60, 88] as const;

/* ------------------------------------------------------------------ bits */

function Chk({ at }: { at: number }) {
  return (
    <span className="jx-fl-chk jx-fl-p" style={{ animationDelay: `${at / SPEED}s` }}>
      <svg viewBox="0 0 24 24" fill="none" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M5 12l4 4 10-10" style={{ animationDelay: `${(at + 0.15) / SPEED}s` }} />
      </svg>
    </span>
  );
}

function Chip({ children }: { children: ReactNode }) {
  return (
    <div className="jx-fl-chip jx-fl-r">
      <i aria-hidden />
      {children}
    </div>
  );
}

/* ------------------------------------------------------------------ the one record */

function Invoice({ step }: { step: number }) {
  return (
    <div className="jx-fl-inv">
      <div className="jx-fl-inv-top">
        <div>
          <span className="jx-fl-inv-kicker">TAX INVOICE</span>
          <span className="jx-fl-inv-no">SI-0024</span>
        </div>
        <span className="jx-fl-pill" data-s={step}>
          <i aria-hidden />
          {PILLS[step]}
        </span>
      </div>
      <div className="jx-fl-inv-rule" />
      <div className="jx-fl-inv-buyer">
        <span>Billed to</span>
        <b>Al-Noor Traders</b>
      </div>
      <div className="jx-fl-inv-lines">
        <div>
          <span>Cotton fabric · 200 m</span>
          <b>80,000</b>
        </div>
        <div>
          <span>Stitching service</span>
          <b>20,000</b>
        </div>
      </div>
      <div className="jx-fl-inv-totals">
        <div>
          <span>Sales tax 18%</span>
          <span>18,000</span>
        </div>
        <div className="jx-fl-inv-grand">
          <b>Total</b>
          <b>Rs 118,000</b>
        </div>
      </div>
      {step >= 2 && (
        <div className="jx-fl-inv-qr jx-fl-slide">
          <svg width="58" height="58" viewBox="0 0 21 21" shapeRendering="crispEdges" role="img" aria-label="FBR QR code">
            <path
              fill="currentColor"
              fillRule="evenodd"
              d="M0 0h7v7H0z M1 1v5h5V1z M14 0h7v7h-7z M15 1v5h5V1z M0 14h7v7H0z M1 15v5h5v-5z"
            />
            <path
              fill="currentColor"
              d="M2 2h3v3H2z M16 2h3v3h-3z M2 16h3v3H2z M9 0h2v3H9z M9 4h3v2H9z M12 8h2v2h-2z M8 8h2v3H8z M16 9h3v2h-3z M0 9h5v2H0z M9 13h2v3H9z M13 13h3v2h-3z M17 15h4v2h-4z M12 17h3v3h-3z M9 18h2v3H9z M18 19h3v2h-3z"
            />
          </svg>
          <div>
            <span>FBR IRN</span>
            <b className="jx-mono">{DEMO_IRN}</b>
          </div>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ per-step panels */

function PanelCreate() {
  const rows: [string, string, boolean][] = [
    ["Customer", "Al-Noor Traders", false],
    ["HS code", "5208.1100", true],
    ["Sales tax", "18%", false],
  ];
  return (
    <>
      <Chip>Auto-fill</Chip>
      {rows.map(([k, v, mono], i) => (
        <div key={k} className="jx-fl-g jx-fl-r" style={{ animationDelay: `${(0.15 + i * 0.45) / SPEED}s` }}>
          <span className="jx-fl-k">{k}</span>
          <span className="jx-fl-v">
            {mono ? <span className="jx-mono">{v}</span> : v}
            <Chk at={0.45 + i * 0.45} />
          </span>
        </div>
      ))}
    </>
  );
}

function PanelValidate() {
  const rows = ["Buyer NTN", "HS code & sale type", "Tax rate", "Totals match"];
  return (
    <>
      <Chip>PRAL validate</Chip>
      {rows.map((label, i) => (
        <div key={label} className="jx-fl-g jx-fl-r" style={{ animationDelay: `${(0.15 + i * 0.4) / SPEED}s` }}>
          <span className="jx-fl-v">{label}</span>
          <Chk at={0.4 + i * 0.4} />
        </div>
      ))}
      <div className="jx-fl-ok jx-mono jx-fl-p" style={{ animationDelay: `${2 / SPEED}s` }}>
        <span>PRAL response</span>
        <span>200 · Valid</span>
      </div>
    </>
  );
}

function PanelFiscalize() {
  return (
    <>
      <Chip>PRAL post</Chip>
      <div className="jx-fl-stamp-box">
        <div className="jx-fl-stamp">FISCALIZED</div>
      </div>
      <div className="jx-fl-g jx-fl-r" style={{ animationDelay: `${1 / SPEED}s` }}>
        <span className="jx-fl-k">IRN</span>
        <span className="jx-mono jx-fl-type" style={{ animationDelay: `${1.2 / SPEED}s` }}>
          {DEMO_IRN}
        </span>
      </div>
      <p className="jx-fl-note jx-fl-r" style={{ animationDelay: `${1.8 / SPEED}s` }}>
        IRN and QR are printed on the PDF.
      </p>
    </>
  );
}

function PanelDeliver() {
  return (
    <>
      <Chip>Delivery</Chip>
      <div className="jx-fl-bubble jx-fl-slide" style={{ animationDelay: `${0.2 / SPEED}s` }}>
        <div className="jx-fl-bubble-file">
          <Image src={LANDING_ASSETS.pdf} alt="" width={30} height={36} className="jx-fl-file-ico" />
          <div>
            <b>SI-0024.pdf</b>
            <span>118 KB · PDF</span>
          </div>
        </div>
        <div className="jx-fl-bubble-meta">
          <span>12:04</span>
          <svg width="16" height="12" viewBox="0 0 20 14" fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" role="img" aria-label="Read">
            <path d="M1 8l4 4L13 2 M8 10l2 2L18 2" />
          </svg>
        </div>
      </div>
      <div className="jx-fl-g jx-fl-r jx-fl-narrow" style={{ animationDelay: `${0.9 / SPEED}s` }}>
        <span className="jx-fl-v">
          <Mail aria-hidden />
          Your own email
        </span>
        <span className="jx-fl-tag">Sent</span>
      </div>
    </>
  );
}

function PanelCollect() {
  const nodes: [string, string][] = [
    ["Friendly", "Day 3"],
    ["Reminder", "Day 7"],
    ["Final notice", "Day 14"],
  ];
  return (
    <>
      <Chip>Reminders</Chip>
      <div className="jx-fl-tl">
        <span className="jx-fl-tl-rail" aria-hidden />
        <span className="jx-fl-tl-fill" aria-hidden />
        {nodes.map(([label, day], i) => (
          <div key={label} className="jx-fl-tl-row jx-fl-r" style={{ animationDelay: `${(0.2 + i * 0.6) / SPEED}s` }}>
            <span className="jx-fl-tl-node" aria-hidden />
            <b>{label}</b>
            <span className="jx-mono">{day}</span>
          </div>
        ))}
        <div className="jx-fl-tl-row jx-fl-tl-row--paid jx-fl-p" style={{ animationDelay: `${2 / SPEED}s` }}>
          <span className="jx-fl-tl-node jx-fl-tl-node--paid" aria-hidden>
            <svg viewBox="0 0 24 24" fill="none" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 12l4 4 10-10" />
            </svg>
          </span>
          <b>Marked paid</b>
          <span className="jx-mono">Stops</span>
        </div>
      </div>
    </>
  );
}

function PanelReport() {
  return (
    <>
      <Chip>Insights</Chip>
      <div className="jx-fl-chart jx-fl-r" style={{ animationDelay: `${0.1 / SPEED}s` }}>
        <div className="jx-fl-chart-top">
          <span>Sales · FY 2026-27</span>
          <span className="jx-mono jx-fl-delta jx-fl-p" style={{ animationDelay: `${1.3 / SPEED}s` }}>
            +118,000
          </span>
        </div>
        <div className="jx-fl-bars" role="img" aria-label="Monthly sales bars rising, latest month highlighted">
          {BARS.map((h, i) => (
            <span
              key={i}
              className={i === BARS.length - 1 ? "jx-fl-bar jx-fl-bar--hi" : "jx-fl-bar"}
              style={{ height: `${h}%`, animationDelay: `${(i === BARS.length - 1 ? 1 : 0.2 + i * 0.1) / SPEED}s` }}
            />
          ))}
        </div>
      </div>
      <div className="jx-fl-chips">
        {["Stock", "Ledger", "Dashboard"].map((label, i) => (
          <span key={label} className="jx-fl-g jx-fl-p jx-fl-pillrow" style={{ animationDelay: `${(1.5 + i * 0.2) / SPEED}s` }}>
            <svg viewBox="0 0 24 24" fill="none" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M5 12l4 4 10-10" />
            </svg>
            {label}
          </span>
        ))}
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ showcase */

export function FlowShowcase() {
  const rootRef = useRef<HTMLDivElement>(null);
  const stepsRef = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(0);
  const [hover, setHover] = useState(false);
  const [visible, setVisible] = useState(false);

  const auto = useRef(true);
  const touch = useRef(false);
  const begun = useRef(0);
  const remaining = useRef(STEP_MS);
  const reset = useRef(false);

  const paused = hover || !visible;

  // Environment: no autoplay with reduced motion, and no hover-pausing on touch screens.
  useEffect(() => {
    auto.current = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    touch.current = window.matchMedia("(hover: none)").matches;
  }, []);

  // Only run while the section is on screen.
  useEffect(() => {
    const el = rootRef.current;
    if (!el || !("IntersectionObserver" in window)) {
      setVisible(true);
      return;
    }
    const io = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { threshold: 0.25 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Advance after the remaining time; a pause keeps the leftover so the bar and timer stay in sync.
  useEffect(() => {
    if (paused || !auto.current) return;
    begun.current = Date.now();
    const t = setTimeout(() => {
      remaining.current = STEP_MS;
      reset.current = true;
      setStep((s) => (s + 1) % FLOW_STEPS.length);
    }, remaining.current);
    return () => {
      clearTimeout(t);
      if (reset.current) reset.current = false;
      else remaining.current = Math.max(200, remaining.current - (Date.now() - begun.current));
    };
  }, [step, paused]);

  // On phones the steps are a horizontal strip: keep the active one centred.
  useEffect(() => {
    const strip = stepsRef.current;
    const btn = strip?.children[step] as HTMLElement | undefined;
    if (!strip || !btn || strip.scrollWidth <= strip.clientWidth + 1) return;
    strip.scrollTo({ left: btn.offsetLeft - (strip.clientWidth - btn.offsetWidth) / 2, behavior: "smooth" });
  }, [step]);

  const pick = (i: number) => {
    if (i === step) return;
    remaining.current = STEP_MS;
    reset.current = true;
    setStep(i);
  };

  return (
    <div
      ref={rootRef}
      className="jx-fl"
      onMouseEnter={() => {
        if (!touch.current) setHover(true);
      }}
      onMouseLeave={() => setHover(false)}
    >
      <div className="jx-fl-steps" ref={stepsRef}>
        {FLOW_STEPS.map((s, i) => {
          const Icon = STEP_ICONS[s.icon];
          const active = i === step;
          return (
            <button
              key={s.title}
              type="button"
              className={`jx-fl-step${active ? " is-active" : ""}${i < step ? " is-done" : ""}`}
              aria-current={active ? "step" : undefined}
              onClick={() => pick(i)}
            >
              {i < FLOW_STEPS.length - 1 && <span className="jx-fl-link" aria-hidden />}
              <span className="jx-fl-ico" aria-hidden>
                <Icon />
              </span>
              <span className="jx-fl-copy">
                <span className="jx-fl-head">
                  <span className="jx-fl-title">{s.title}</span>
                  <span className="jx-mono jx-fl-num">{`0${i + 1}`}</span>
                </span>
                {active && (
                  <span className="jx-fl-track" aria-hidden>
                    <span
                      className="jx-fl-fill"
                      style={{ animationDuration: `${STEP_MS}ms`, animationPlayState: paused ? "paused" : "running" }}
                    />
                  </span>
                )}
              </span>
            </button>
          );
        })}
      </div>

      <div className="jx-fl-cap" aria-hidden>
        <span className="jx-fl-cap-text">{FLOW_STEPS[step].body}</span>
        <span className="jx-fl-track">
          <span
            key={step}
            className="jx-fl-fill"
            style={{ animationDuration: `${STEP_MS}ms`, animationPlayState: paused ? "paused" : "running" }}
          />
        </span>
      </div>

      <div className="jx-fl-stage">
        <Invoice step={step} />
        <div className="jx-fl-panel" key={step}>
          {step === 0 && <PanelCreate />}
          {step === 1 && <PanelValidate />}
          {step === 2 && <PanelFiscalize />}
          {step === 3 && <PanelDeliver />}
          {step === 4 && <PanelCollect />}
          {step === 5 && <PanelReport />}
        </div>
      </div>
    </div>
  );
}
