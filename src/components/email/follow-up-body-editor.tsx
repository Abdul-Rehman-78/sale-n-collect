"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

export type FollowUpBodyEditorLayout = "autoHeight" | "fill";

/**
 * Email canvas colour, painted inside the preview iframe only. It is not app chrome: the email
 * is previewed on this light background in both themes, so it deliberately does not follow the
 * ERP tokens. The app-chrome wrapper around the iframe uses var(--color-field).
 */
const EMAIL_CANVAS_BG = "#f4f4f5";

function looksLikeFullEmailDocument(html: string): boolean {
  const t = html.trim();
  if (!t) return false;
  return (
    /<!DOCTYPE\s+html/i.test(t) ||
    /class=["'][^"']*sf-plat-card[^"']*["']/i.test(t) ||
    (/cid:/i.test(t) && /sf-plat-/i.test(t))
  );
}

function normalizeContentEditableHtml(html: string): string {
  return html.replace(/\u00a0/g, " ").trim();
}

function sanitizeComposerHtml(html: string): string {
  return html
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "")
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "");
}

const EDITOR_LAYOUT_CSS = `
      body > table[role="presentation"] {
        width: 100% !important;
      }
      .sf-plat-outer-pad {
        width: 100% !important;
        box-sizing: border-box !important;
      }
      table.sf-plat-card {
        width: 100% !important;
        max-width: 560px !important;
        margin-left: auto !important;
        margin-right: auto !important;
      }
      .sf-plat-card,
      .sf-plat-card td,
      .sf-plat-body {
        text-align: left !important;
      }
      img {
        max-width: 100% !important;
        height: auto !important;
      }
      [contenteditable="true"],
      [contenteditable="true"]:focus,
      [contenteditable="true"]:focus-visible,
      .sf-plat-body,
      .sf-plat-body:focus,
      .sf-plat-body:focus-visible {
        outline: none !important;
        box-shadow: none !important;
      }
`;

function injectEditorCss(doc: Document, layout: FollowUpBodyEditorLayout) {
  const styleId = "erp-followup-editor-css";
  const overflow =
    layout === "fill"
      ? `
      html, body {
        margin: 0 !important;
        padding: 0 !important;
        overflow: auto !important;
        box-sizing: border-box !important;
        background-color: ${EMAIL_CANVAS_BG} !important;
        height: 100% !important;
      }
`
      : `
      html, body {
        margin: 0 !important;
        padding: 0 !important;
        overflow: hidden !important;
        box-sizing: border-box !important;
        background-color: ${EMAIL_CANVAS_BG} !important;
      }
`;
  const existing = doc.getElementById(styleId);
  const text = `${overflow}${EDITOR_LAYOUT_CSS}`;
  if (existing) {
    existing.textContent = text;
    return;
  }
  const style = doc.createElement("style");
  style.id = styleId;
  style.textContent = text;
  doc.head.appendChild(style);
}

function sizeIframeToDocument(iframe: HTMLIFrameElement, layout: FollowUpBodyEditorLayout) {
  const doc = iframe.contentDocument;
  if (!doc?.documentElement) return;
  injectEditorCss(doc, layout);
  if (layout === "fill") {
    iframe.style.height = "100%";
    return;
  }
  const height = Math.ceil(
    Math.max(
      doc.documentElement.scrollHeight,
      doc.body?.scrollHeight ?? 0,
      doc.documentElement.offsetHeight,
      doc.body?.offsetHeight ?? 0,
    ),
  );
  iframe.style.height = `${Math.max(height, 1)}px`;
}

export function FollowUpBodyEditor({
  htmlBody,
  previewHtml,
  onHtmlBodyChange,
  disabled,
  layout = "autoHeight",
  documentKey,
  className,
  iframeTitle = "Follow-up email body",
  ariaLabel = "Follow-up email body",
}: {
  htmlBody: string;
  previewHtml: string;
  onHtmlBodyChange: (html: string) => void;
  disabled?: boolean;
  layout?: FollowUpBodyEditorLayout;
  documentKey?: string;
  className?: string;
  iframeTitle?: string;
  ariaLabel?: string;
}) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const onChangeRef = useRef(onHtmlBodyChange);

  const useIframe = Boolean(previewHtml.trim()) || looksLikeFullEmailDocument(htmlBody);

  useEffect(() => {
    onChangeRef.current = onHtmlBodyChange;
  }, [onHtmlBodyChange]);

  useEffect(() => {
    if (!useIframe) return;
    const iframe = iframeRef.current;
    if (!iframe) return;

    const relayout = () => sizeIframeToDocument(iframe, layout);

    const attach = () => {
      const doc = iframe.contentDocument;
      if (!doc) return;
      relayout();

      const target = doc.querySelector<HTMLElement>(".sf-plat-body");
      if (!target) {
        relayout();
        return;
      }
      target.contentEditable = disabled ? "false" : "true";
      target.spellcheck = false;

      const onInput = () => {
        const html = sanitizeComposerHtml(normalizeContentEditableHtml(target.innerHTML));
        onChangeRef.current(html);
        if (layout !== "fill") relayout();
      };
      target.addEventListener("input", onInput);

      return () => {
        target.removeEventListener("input", onInput);
      };
    };

    let detach: (() => void) | undefined;
    const onLoad = () => {
      detach?.();
      detach = attach();
    };
    iframe.addEventListener("load", onLoad);
    if (iframe.contentDocument?.readyState === "complete") {
      detach = attach();
    }
    return () => {
      iframe.removeEventListener("load", onLoad);
      detach?.();
    };
  }, [useIframe, previewHtml, disabled, layout, documentKey]);

  if (useIframe) {
    const srcDoc = previewHtml.trim() || htmlBody;
    return (
      <div
        ref={containerRef}
        className={cn(
          layout === "fill"
            ? "h-full min-h-0 w-full min-w-0 overflow-hidden bg-[var(--color-field)]"
            : "w-full min-w-0 overflow-hidden rounded-xl border border-border bg-[var(--color-field)]",
          className,
        )}
      >
        <iframe
          key={documentKey ?? previewHtml}
          ref={iframeRef}
          title={iframeTitle}
          aria-label={ariaLabel}
          sandbox="allow-same-origin"
          scrolling={layout === "fill" ? "yes" : "no"}
          srcDoc={srcDoc}
          className={cn(
            "block w-full min-w-0 border-0",
            layout === "fill" && "h-full",
          )}
        />
      </div>
    );
  }

  return null;
}
