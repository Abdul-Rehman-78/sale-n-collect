"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import {
  Check,
  ChartNoAxesColumn,
  FileUp,
  MessageSquare,
  ReceiptText,
  Sparkles,
  type LucideIcon,
} from "lucide-react";
import {
  AI_CAPS,
  AVATARS,
  LANDING_ASSETS as A,
  type AiCapIcon,
} from "@/components/landing/landing-content";

/** Speed-up for the choreography: same factor as the flow showcase. */
const SPEED = 4.47;

const TAB_MS = 9000 / SPEED;

const ICONS: Record<AiCapIcon, LucideIcon> = {
  reply: MessageSquare,
  ask: ChartNoAxesColumn,
  import: FileUp,
  report: ReceiptText,
};

const SCENE_LABELS = [
  { label: "WhatsApp · Hamza", tag: "Sample" },
  { label: "Ask your data", tag: "Sample data" },
  { label: "Purchases · Import", tag: "Sample" },
  { label: "Insights · Business analysis", tag: "Sample data" },
] as const;

const REPLY_TEXT =
  "Wa‘alaikum salam Hamza sahab. October ka bill (SI-0019) aur November ka SI-0024 dono attach hain. Total outstanding Rs 177,000 hai. Agar is hafte clear ho sake to behtar. Shukriya!";
const SUMMARY_TEXT =
  "Sales are up on last month, mostly from repeat customers. Three posted invoices still wait on FBR.";

const delay = (s: number): CSSProperties => ({ animationDelay: `${s / SPEED}s` });

function Words({ text, start, gap }: { text: string; start: number; gap: number }) {
  return (
    <>
      {text.split(" ").map((t, i) => (
        <span key={i} className="jx-ai-word" style={delay(Number((start + i * gap).toFixed(2)))}>
          {t}
        </span>
      ))}
    </>
  );
}

function ReplyScene() {
  return (
    <div className="jx-ai-scene">
      <div className="jx-ai-who jx-ai-rise" style={delay(0.1)}>
        <Image src={AVATARS.hamza} alt="" width={36} height={36} className="jx-ai-av" />
        <span>
          <b>Hamza</b> · Northline Packaging
        </span>
      </div>
      <div className="jx-ai-bubble jx-ai-rise" style={delay(0.3)}>
        Salam, can you resend October’s bill? And how much do we owe in total?
      </div>
      <div className="jx-ai-reading">
        <span className="jx-ai-lbl jx-ai-rise" style={delay(0.9)}>
          Reading ledger
        </span>
        <span className="jx-ai-chip jx-ai-pop" style={delay(1.2)}>Balance Rs 177,000</span>
        <span className="jx-ai-chip jx-ai-pop" style={delay(1.5)}>2 unpaid</span>
        <span className="jx-ai-chip jx-ai-pop" style={delay(1.8)}>Oldest 18 days</span>
        <span className="jx-ai-chip jx-ai-pop" style={delay(2.1)}>Roman Urdu</span>
      </div>
      <div className="jx-ai-draft jx-ai-rise" style={delay(2.6)}>
        <div className="jx-ai-draft-lbl">
          <Sparkles aria-hidden />
          Suggested reply
        </div>
        <p>
          <Words text={REPLY_TEXT} start={3} gap={0.07} />
        </p>
        <div className="jx-ai-att jx-ai-rise" style={delay(5.2)}>
          <span>SI-0019.pdf</span>
          <span>SI-0024.pdf</span>
        </div>
      </div>
      <div className="jx-ai-actions jx-ai-rise" style={delay(5.6)} aria-hidden>
        <span className="jx-ai-btn jx-ai-btn--go">Approve &amp; send</span>
        <span className="jx-ai-btn">Edit</span>
        <span className="jx-ai-btn">Make it firmer</span>
        <span className="jx-ai-btn">English</span>
      </div>
    </div>
  );
}

const DEBTORS = [
  { name: "Northline Packaging", amount: "177,000", width: "100%", row: 2.4, bar: 2.5 },
  { name: "Unity Stores", amount: "140,000", width: "79%", row: 2.7, bar: 2.8 },
  { name: "Crescent Traders", amount: "95,000", width: "54%", row: 3, bar: 3.1 },
];

function AskScene() {
  return (
    <div className="jx-ai-scene">
      <div className="jx-ai-q">
        <span className="jx-ai-typed">Which customers are overdue?</span>
        <span className="jx-ai-caret" aria-hidden />
      </div>
      <div className="jx-ai-big jx-ai-rise" style={delay(2)}>
        <span>Rs 412,000</span>
        <small>overdue · 3 customers</small>
      </div>
      <div className="jx-ai-dbars">
        {DEBTORS.map((d) => (
          <div key={d.name} className="jx-ai-dbar jx-ai-rise" style={delay(d.row)}>
            <span>{d.name}</span>
            <span className="jx-ai-track">
              <i style={{ ...delay(d.bar), width: d.width }} />
            </span>
            <span>{d.amount}</span>
          </div>
        ))}
      </div>
      <p className="jx-ai-note jx-ai-rise" style={delay(3.6)}>
        Figures first. Two lines, no digging through reports.
      </p>
    </div>
  );
}

const STEPS: [string, number][] = [
  ["Upload", 0.4],
  ["Extract", 1.6],
  ["Review & match", 3.4],
  ["Draft", 4.4],
];

const LINES: [string, string, string, number][] = [
  ["Corrugated box 12×10", "200", "85", 2.1],
  ["Packing tape 48mm", "60", "140", 2.5],
  ["Bubble wrap roll", "24", "1,150", 2.9],
];

function ImportScene() {
  return (
    <div className="jx-ai-scene">
      <div className="jx-ai-file jx-ai-rise" style={delay(0.1)}>
        <span className="jx-ai-thumb" aria-hidden>
          <i />
        </span>
        <div>
          <div className="jx-ai-file-name">Unity-Stores-bill.pdf</div>
          <div className="jx-ai-file-meta">PDF · supplier bill</div>
        </div>
      </div>
      <div className="jx-ai-steps">
        {STEPS.map(([label, s]) => (
          <span key={label} className="jx-ai-step" style={delay(s)}>
            {label}
          </span>
        ))}
      </div>
      <div className="jx-ai-lines">
        <div className="jx-ai-ln jx-ai-ln--h jx-ai-rise" style={delay(1.7)}>
          <span>Item</span>
          <span>Qty</span>
          <span>Rate</span>
        </div>
        {LINES.map(([item, qty, rate, s]) => (
          <div key={item} className="jx-ai-ln jx-ai-rise" style={delay(s)}>
            <span>{item}</span>
            <span>{qty}</span>
            <span>{rate}</span>
          </div>
        ))}
      </div>
      <div className="jx-ai-ok jx-ai-pop" style={delay(4.8)}>
        <Check aria-hidden />
        Draft purchase invoice ready to review
      </div>
    </div>
  );
}

const BARS = [
  { h: 46, d: 0.2 },
  { h: 58, d: 0.3 },
  { h: 52, d: 0.4 },
  { h: 70, d: 0.5 },
  { h: 78, d: 0.6 },
  { h: 92, d: 0.7, hi: true },
];

function ReportScene() {
  return (
    <div className="jx-ai-scene jx-ai-report">
      <div className="jx-ai-report-heading">
        <div><span>Monthly sales · PKR</span><strong>2.48 million</strong></div>
        <span className="jx-ai-report-growth">↑ 18% this month</span>
      </div>
      <div className="jx-ai-chart" role="img" aria-label="Sales from June to November: 1.24, 1.56, 1.40, 1.89, 2.10 and 2.48 million rupees.">
        {BARS.map((b) => (
          <i key={b.d} className={b.hi ? "is-hi" : undefined} style={{ ...delay(b.d), height: `${b.h}%` }} />
        ))}
      </div>
      <div className="jx-ai-report-months" aria-hidden>
        {["Jun", "Jul", "Aug", "Sep", "Oct", "Nov"].map((month) => <span key={month}>{month}</span>)}
      </div>
      <div className="jx-ai-report-charts">
        <div className="jx-ai-report-panel jx-ai-rise" style={delay(0.8)}>
          <h4>Sales by customer</h4>
          {[
            { name: "Atlas Trading", share: 46 },
            { name: "Northline", share: 32 },
            { name: "Other customers", share: 22 },
          ].map(({ name, share }) => (
            <div className="jx-ai-report-customer" key={name}>
              <span>{name}</span><b>{share}%</b>
              <span className="jx-ai-report-track"><i style={{ width: `${share}%` }} /></span>
            </div>
          ))}
        </div>
        <div className="jx-ai-report-panel jx-ai-rise" style={delay(1)}>
          <h4>FBR fiscalization</h4>
          <div className="jx-ai-report-fbr">
            <div className="jx-ai-report-donut" role="img" aria-label="125 of 128 invoices fiscalized, 97.7 percent">
              <strong>97.7%<span>fiscalized</span></strong>
            </div>
            <div className="jx-ai-report-legend">
              <span><i />125 fiscalized</span>
              <span><i />3 pending</span>
            </div>
          </div>
        </div>
      </div>
      <div className="jx-ai-draft jx-ai-draft--sum jx-ai-rise" style={delay(1.4)}>
        <div className="jx-ai-draft-lbl">
          <Sparkles aria-hidden />
          What changed, in plain language
        </div>
        <p>
          <Words text={SUMMARY_TEXT} start={1.9} gap={0.09} />
        </p>
      </div>
    </div>
  );
}

/** Four-tab AI showcase: one animated scene at a time, auto-advancing until the visitor picks a tab. */
const SCENES = [ReplyScene, AskScene, ImportScene, ReportScene] as const;

export function AiShowcase() {
  const rootRef = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState(0);
  const [started, setStarted] = useState(false);
  const [paused, setPaused] = useState(false);

  // Start the first scene only once it is on screen.
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setPaused(true);
      setStarted(true);
      return;
    }
    if (!("IntersectionObserver" in window)) {
      setStarted(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setStarted(true);
          io.disconnect();
        }
      },
      { threshold: 0.3 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Auto-advance; each tab (or a restart after a manual pick) gets the full interval.
  useEffect(() => {
    if (!started || paused) return;
    const id = window.setTimeout(() => setTab((t) => (t + 1) % AI_CAPS.length), TAB_MS);
    return () => window.clearTimeout(id);
  }, [started, paused, tab]);

  return (
    <div className="jx-ai-grid jx-reveal" ref={rootRef}>
      <div className="jx-ai-sidebar">
        <div className="jx-ai-tabs" role="tablist" aria-label="What the copilot does">
          {AI_CAPS.map((c, i) => {
            const Icon = ICONS[c.icon];
            const on = i === tab;
            return (
              <button
                key={c.title}
                type="button"
                role="tab"
                id={`jx-ai-tab-${i}`}
                aria-selected={on}
                aria-controls="jx-ai-stage"
                className={`jx-ai-tab${on ? " is-on" : ""}`}
                onClick={() => {
                  setTab(i);
                  setPaused(true);
                }}
              >
                <span className="jx-ai-tab-row">
                  <span className="jx-ai-tab-ico">
                    <Icon aria-hidden />
                  </span>
                  <span className="jx-ai-tab-title">{c.title}</span>
                </span>
                {on && started ? (
                  <span className="jx-ai-bar" aria-hidden>
                    <i className={paused ? "is-still" : undefined} style={{ animationDuration: `${TAB_MS}ms` }} />
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>

        <div className="jx-ai-foot">
          <span>
            <b>Read-only by design.</b> It drafts and explains. You decide.
          </span>
          <span className="jx-ai-models">
            <span className="jx-ai-models-lbl">Runs on</span>
            <span className="jx-ai-model jx-ai-model--openai">
              <Image src={A.openai} alt="" width={26} height={26} />
              OpenAI
            </span>
            <span className="jx-ai-model">
              <Image src={A.gemini} alt="" width={26} height={26} />
              Gemini
            </span>
          </span>
        </div>
      </div>

      <div className="jx-ai-stage" id="jx-ai-stage" role="tabpanel" aria-labelledby={`jx-ai-tab-${tab}`}>
        <div className="jx-ai-scenes">
          {SCENES.map((Scene, i) => {
            const visible = started && tab === i;
            return (
              <div
                key={i}
                className="jx-ai-scene-slot"
                data-active={visible}
                aria-hidden={!visible}
                inert={!visible}
              >
                <div className="jx-ai-stage-top">
                  <b>{SCENE_LABELS[i].label}</b>
                  <span className="jx-ai-pill">{SCENE_LABELS[i].tag}</span>
                </div>
                <Scene key={visible ? "active" : "idle"} />
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
