"use client";

import { createContext, useContext } from "react";
import type { BlockStyleKey } from "@/lib/print-format-editor";

/**
 * Which styled text block is selected in the Print Formats preview. Only the preview provides this context;
 * on the real invoice the default (no selection, no-op select) applies and nothing is clickable for styling.
 */
export type BlockSelection = {
  selected: BlockStyleKey | null;
  select: (key: BlockStyleKey) => void;
};

export const BlockSelectionContext = createContext<BlockSelection>({ selected: null, select: () => {} });

export function useBlockSelection() {
  return useContext(BlockSelectionContext);
}

/**
 * A text line that selects its own style key when clicked in the preview. Server-rendered print components use this
 * instead of calling the hook themselves.
 */
export function SelectableText({
  styleKey,
  className,
  style,
  children,
}: {
  styleKey: BlockStyleKey;
  className?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
}) {
  const { selected, select } = useBlockSelection();
  return (
    <div
      className={className}
      style={style}
      data-style-key={styleKey}
      data-selected={selected === styleKey ? "true" : undefined}
      onPointerDown={() => select(styleKey)}
    >
      {children}
    </div>
  );
}
