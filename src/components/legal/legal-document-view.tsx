"use client";

import { Fragment, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { AppLink as Link } from "@/components/loading/app-link";
import { useAuthFlow } from "@/lib/i18n/use-auth-flow";
import type { AppLocale } from "@/lib/i18n/locale";
import { LEGAL_DOCUMENTS } from "@/lib/legal/legal-documents";
import { LEGAL_SUPPORT_EMAIL, LEGAL_SUPPORT_PHONE } from "@/lib/legal/legal-types";
import { cn } from "@/lib/utils";

type LegalDoc = "terms" | "privacy";

const linkClass = "text-[var(--color-forest)] underline underline-offset-2 hover:no-underline";

/** Page chrome (not the legal text itself), per locale. */
const CHROME: Record<AppLocale, { eyebrow: string; onThisPage: string; terms: string; privacy: string; switchLabel: string }> = {
  en: { eyebrow: "Legal", onThisPage: "On this page", terms: "Terms", privacy: "Privacy", switchLabel: "Legal documents" },
  ur: { eyebrow: "Qanooni", onThisPage: "Is page par", terms: "Shartein", privacy: "Privacy", switchLabel: "Qanooni documents" },
  "ur-ar": { eyebrow: "قانونی", onThisPage: "اس صفحے پر", terms: "شرائط", privacy: "رازداری", switchLabel: "قانونی دستاویزات" },
};

/** Renders `**bold**`, `` `code` ``, `{{email}}` (mailto link) and `{{phone}}` in legal copy. */
function renderInline(text: string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\{\{email\}\}|\{\{phone\}\})/g);
  return parts.map((part, index) => {
    if (!part) return null;
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={index} className="font-semibold text-[var(--color-ink)]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code key={index} className="rounded bg-[var(--color-field)] px-1.5 py-0.5 text-[0.85em] text-[var(--color-ink)]">
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part === "{{email}}") {
      return (
        <a key={index} href={`mailto:${LEGAL_SUPPORT_EMAIL}`} className={linkClass}>
          {LEGAL_SUPPORT_EMAIL}
        </a>
      );
    }
    if (part === "{{phone}}") {
      return (
        <span key={index} dir="ltr" className="inline-block">
          {LEGAL_SUPPORT_PHONE}
        </span>
      );
    }
    return <Fragment key={index}>{part}</Fragment>;
  });
}

const sectionId = (index: number) => `section-${index + 1}`;
const pad = (n: number) => String(n).padStart(2, "0");

/** Highlights which section is in view while scrolling. */
function useActiveSection(count: number) {
  const [active, setActive] = useState(0);
  const lockUntil = useRef(0);

  useEffect(() => {
    const els = Array.from({ length: count }, (_, i) => document.getElementById(sectionId(i))).filter(
      (el): el is HTMLElement => Boolean(el),
    );
    if (!els.length) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (Date.now() < lockUntil.current) return;
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActive(els.indexOf(visible[0].target as HTMLElement));
      },
      { rootMargin: "-15% 0px -70% 0px" },
    );
    els.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [count]);

  const jump = (index: number) => {
    lockUntil.current = Date.now() + 700;
    setActive(index);
    const el = document.getElementById(sectionId(index));
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    window.history.replaceState(null, "", `#${sectionId(index)}`);
  };

  return { active, jump };
}

/** Terms or Privacy Policy, shown in the language selected in the sign-in toggle. */
export function LegalDocumentView({ doc }: { doc: LegalDoc }) {
  const { locale, dir } = useAuthFlow();
  const content = LEGAL_DOCUMENTS[doc][locale];
  const chrome = CHROME[locale];
  const { active, jump } = useActiveSection(content.sections.length);
  const [tocOpen, setTocOpen] = useState(false);

  const toc = (
    <ol className="space-y-0.5">
      {content.sections.map((section, index) => {
        const isActive = index === active;
        return (
          <li key={sectionId(index)}>
            <a
              href={`#${sectionId(index)}`}
              onClick={(event) => {
                event.preventDefault();
                jump(index);
                setTocOpen(false);
              }}
              aria-current={isActive ? "location" : undefined}
              className={cn(
                "flex min-h-8 items-baseline gap-2 border-s-2 py-1.5 ps-3 pe-2 text-[13px] leading-snug transition-colors",
                isActive
                  ? "border-[var(--color-forest)] font-medium text-[var(--color-forest)]"
                  : "border-[var(--color-border-subtle)] text-[var(--color-muted-on-field)] hover:text-[var(--color-ink)]",
              )}
            >
              <span className="text-[11px] tabular-nums opacity-70" dir="ltr">
                {pad(index + 1)}
              </span>
              <span>{section.title}</span>
            </a>
          </li>
        );
      })}
    </ol>
  );

  return (
    <article dir={dir} className="mx-auto w-full max-w-5xl px-5 pb-16 pt-8 sm:px-6 sm:pt-12">
      <header className="max-w-2xl">
        <nav
          aria-label={chrome.switchLabel}
          className="mb-6 inline-flex gap-0.5 rounded-full border border-[var(--color-border-subtle)] bg-card p-0.5 text-[13px]"
        >
          {(["terms", "privacy"] as const).map((key) => (
            <Link
              key={key}
              href={`/${key}`}
              aria-current={key === doc ? "page" : undefined}
              className={cn(
                "inline-flex min-h-8 items-center rounded-full px-4 transition-colors",
                key === doc
                  ? "bg-[var(--color-forest)] text-white"
                  : "text-[var(--color-muted-on-field)] hover:text-[var(--color-ink)]",
              )}
            >
              {chrome[key]}
            </Link>
          ))}
        </nav>
        <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-[var(--color-muted-on-field)]">
          {chrome.eyebrow}
        </p>
        <h1 className="mt-1.5 text-3xl font-semibold tracking-[-0.35px] text-[var(--color-ink)] sm:text-4xl">
          {content.title}
        </h1>
        <p className="mt-4 inline-flex rounded-full bg-[var(--color-lime)] px-3 py-1 text-xs font-medium text-[#274b3f]">
          {content.updated}
        </p>
        <p className="mt-4 text-[15px] leading-7 text-[var(--color-muted-on-field)]">{content.summary}</p>
      </header>

      <dl
        style={{ "--cols": content.highlights.length } as CSSProperties}
        className="mt-8 grid gap-x-6 gap-y-4 rounded-3xl border border-[var(--color-border-subtle)] bg-card p-5 sm:grid-cols-2 sm:p-6 lg:[grid-template-columns:repeat(var(--cols),minmax(0,1fr))]"
      >
        {content.highlights.map((item) => (
          <div key={item.label} className="min-w-0">
            <dt className="text-xs text-[var(--color-muted-on-field)]">{item.label}</dt>
            <dd className="mt-1 break-words text-[13px] leading-snug text-[var(--color-ink)]">{renderInline(item.text)}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-8 lg:grid lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-10">
        <aside className="mb-6 lg:mb-0">
          <details
            open={tocOpen}
            onToggle={(event) => setTocOpen(event.currentTarget.open)}
            className="group rounded-2xl border border-[var(--color-border-subtle)] bg-card lg:hidden"
          >
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between px-4 text-sm font-medium text-[var(--color-ink)] [&::-webkit-details-marker]:hidden">
              {chrome.onThisPage}
              <ChevronDown className="size-4 text-[var(--color-muted-on-field)] transition-transform group-open:rotate-180" aria-hidden />
            </summary>
            <nav aria-label={chrome.onThisPage} className="px-4 pb-3">
              {toc}
            </nav>
          </details>
          <nav aria-label={chrome.onThisPage} className="sticky top-6 hidden max-h-[calc(100dvh-3rem)] overflow-y-auto lg:block [scrollbar-width:none]">
            <p className="mb-3 text-xs text-[var(--color-muted-on-field)]">{chrome.onThisPage}</p>
            {toc}
          </nav>
        </aside>

        <div className="rounded-3xl border border-[var(--color-border-subtle)] bg-card px-5 sm:px-8">
          {content.sections.map((section, index) => (
            <section
              key={sectionId(index)}
              id={sectionId(index)}
              className="grid scroll-mt-6 gap-x-4 gap-y-1 border-b border-[var(--color-border-subtle)] py-6 last:border-b-0 sm:grid-cols-[2.5rem_minmax(0,1fr)]"
            >
              <span className="pt-1 text-xs tabular-nums text-[var(--color-muted-on-field)]" dir="ltr">
                {pad(index + 1)}
              </span>
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-[var(--color-ink)] sm:text-[17px]">{section.title}</h2>
                <div className="mt-2 space-y-3 text-[15px] leading-7 text-[var(--color-ink)]/80">
                  {section.blocks.map((block, blockIndex) =>
                    block.kind === "p" ? (
                      <p key={blockIndex}>{renderInline(block.text)}</p>
                    ) : (
                      <ul key={blockIndex} className="space-y-2">
                        {block.items.map((item) => (
                          <li key={item} className="flex gap-3">
                            <span aria-hidden className="mt-[0.7rem] size-1.5 shrink-0 rounded-full bg-[var(--color-lime-strong)]" />
                            <span className="min-w-0">{renderInline(item)}</span>
                          </li>
                        ))}
                      </ul>
                    ),
                  )}
                </div>
              </div>
            </section>
          ))}
        </div>
      </div>
    </article>
  );
}
