"use client";

import { Button } from "@/components/ui/button";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import {
  BLOCK_FONT_SIZE_MAX,
  BLOCK_FONT_SIZE_MIN,
  BLOCK_STYLE_LABELS,
  PRINT_FONTS,
  type BlockStyleKey,
  type BlockTextStyle,
  type PrintFontId,
} from "@/lib/print-format-editor";
import { cn } from "@/lib/utils";

const CONTROL = "h-9 rounded-md border border-[var(--color-border-subtle)] bg-background px-2 text-sm";

/** Canva-style strip for the selected text block: bold, italic, font, size and colour. Preview only, never printed. */
export function BlockStyleToolbar({
  styleKey,
  style,
  onChange,
  onClose,
}: {
  styleKey: BlockStyleKey;
  style: BlockTextStyle;
  onChange: (patch: Partial<BlockTextStyle>) => void;
  onClose: () => void;
}) {
  return (
    <div
      role="toolbar"
      aria-label={`${BLOCK_STYLE_LABELS[styleKey]} style`}
      className="mb-3 flex flex-nowrap items-center justify-center gap-2 overflow-x-auto rounded-xl border border-[var(--color-border-subtle)] bg-card px-3 py-2 shadow-sm"
    >
      <span className="mr-1 text-sm font-semibold">{BLOCK_STYLE_LABELS[styleKey]}</span>
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-pressed={style.bold}
        aria-label="Bold"
        onClick={() => onChange({ bold: !style.bold })}
        className={cn("min-w-9 font-bold", style.bold && "bg-primary/10 text-primary")}
      >
        B
      </Button>
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-pressed={style.italic}
        aria-label="Italic"
        onClick={() => onChange({ italic: !style.italic })}
        className={cn("min-w-9 italic", style.italic && "bg-primary/10 text-primary")}
      >
        I
      </Button>
      <div className="w-40 shrink-0">
        <ErpDropdown
          aria-label="Font"
          size="sm"
          minMenuWidth={200}
          value={style.font}
          options={PRINT_FONTS.map((font) => ({ value: font.id, label: font.label }))}
          onChange={(value) => onChange({ font: value as PrintFontId })}
        />
      </div>
      <label className="flex items-center gap-1.5 text-sm">
        Size
        <input
          type="number"
          inputMode="numeric"
          min={BLOCK_FONT_SIZE_MIN}
          max={BLOCK_FONT_SIZE_MAX}
          value={style.size}
          onChange={(event) => {
            const next = Math.round(Number(event.target.value));
            if (!Number.isFinite(next)) return;
            onChange({ size: Math.min(BLOCK_FONT_SIZE_MAX, Math.max(BLOCK_FONT_SIZE_MIN, next)) });
          }}
          className={cn(CONTROL, "w-16 tabular-nums")}
        />
      </label>
      <label className="flex items-center gap-1.5 text-sm">
        Colour
        <input
          type="color"
          aria-label="Text colour"
          value={style.color}
          onChange={(event) => onChange({ color: event.target.value })}
          className="h-9 w-10 cursor-pointer rounded-md border border-[var(--color-border-subtle)] bg-background p-1"
        />
      </label>
      <Button type="button" variant="ghost" size="sm" onClick={onClose}>
        Done
      </Button>
    </div>
  );
}
