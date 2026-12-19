import type { ReactNode } from "react";
import { createElement, Fragment } from "react";

const WA_FORMAT_RE = /(```[\s\S]+?```|\*[^*\n]+\*|_[^_\n]+_|~[^~\n]+~)/g;

/** Renders WhatsApp template body formatting (*bold*, _italic_, ~strike~, ```mono```). */
export function reactNodesFromWhatsAppBody(text: string): ReactNode {
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let key = 0;
  for (const match of text.matchAll(WA_FORMAT_RE)) {
    const index = match.index ?? 0;
    if (index > lastIndex) {
      nodes.push(text.slice(lastIndex, index));
    }
    const token = match[0];
    const inner =
      token.startsWith("```") ? token.slice(3, -3) : token.slice(1, -1);
    if (token.startsWith("*")) {
      nodes.push(createElement("strong", { key, className: "font-semibold" }, inner));
    } else if (token.startsWith("_")) {
      nodes.push(createElement("em", { key }, inner));
    } else if (token.startsWith("~")) {
      nodes.push(createElement("s", { key }, inner));
    } else {
      nodes.push(
        createElement(
          "code",
          { key, className: "rounded bg-black/5 px-0.5 font-mono text-[13px]" },
          inner,
        ),
      );
    }
    key += 1;
    lastIndex = index + token.length;
  }
  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return createElement(Fragment, null, ...nodes);
}
