"use client";

import { useMemo } from "react";
import { findMatchRanges } from "@/lib/command-palette-intent";

export function HighlightedText({
  text,
  query,
  className,
}: {
  text: string;
  query: string;
  className?: string;
}) {
  const ranges = useMemo(() => findMatchRanges(text, query), [text, query]);
  if (!ranges.length) {
    return <span className={className}>{text}</span>;
  }

  const parts: React.ReactNode[] = [];
  let cursor = 0;
  ranges.forEach(([start, end], index) => {
    if (start > cursor) {
      parts.push(text.slice(cursor, start));
    }
    parts.push(
      <mark key={`${start}-${end}-${index}`} className="erp-cmdk-mark font-semibold">
        {text.slice(start, end)}
      </mark>,
    );
    cursor = end;
  });
  if (cursor < text.length) {
    parts.push(text.slice(cursor));
  }

  return <span className={className}>{parts}</span>;
}
