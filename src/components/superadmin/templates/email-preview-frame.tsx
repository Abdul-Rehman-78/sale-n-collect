"use client";

import { useMemo } from "react";

/** Pull `<style>` blocks and body markup from a full HTML email document for in-page preview. */
export function extractEmailPreviewMarkup(html: string): string {
  const styles = [...html.matchAll(/<style[^>]*>[\s\S]*?<\/style>/gi)].map((m) => m[0]).join("");
  const body = html.match(/<body[^>]*>([\s\S]*)<\/body>/i)?.[1]?.trim() ?? html;
  return `${styles}${body}`;
}

/**
 * Renders transactional email HTML at its natural height (no iframe sizing), so the full card
 * including footer is always visible.
 */
export function EmailPreviewFrame({
  html,
  title,
  companyLogoSrc,
}: {
  html: string;
  title: string;
  companyLogoSrc?: string | null;
}) {
  const markup = useMemo(() => {
    const extracted = extractEmailPreviewMarkup(html);
    if (!companyLogoSrc) return extracted;
    const src = companyLogoSrc.replaceAll('"', "%22");
    return extracted.replaceAll('src="__jadeedx_company_logo__"', `src="${src}"`);
  }, [html, companyLogoSrc]);

  return (
    <div
      role="document"
      aria-label={title}
      className="w-full min-w-0 overflow-x-hidden rounded-xl border border-[var(--color-border-subtle)] bg-[#f1f0ec]"
    >
      <div
        className="pointer-events-none min-h-[280px] max-w-full select-none px-2 py-6 sm:min-h-[320px] sm:px-6 sm:py-10 [&_a]:cursor-default [&_img]:h-auto! [&_img]:max-w-full! [&_table]:max-w-full! [&_td]:break-words [&_*]:max-w-full"
        dangerouslySetInnerHTML={{ __html: markup }}
      />
    </div>
  );
}
