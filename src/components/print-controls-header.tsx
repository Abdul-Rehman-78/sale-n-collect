"use client";

import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  CUSTOM_BLOCK_BODY_MAX,
  CUSTOM_BLOCK_DEFAULT_TITLES,
  CUSTOM_BLOCK_KINDS,
  CUSTOM_BLOCK_LABELS,
  CUSTOM_BLOCK_TITLE_MAX,
  MAX_CUSTOM_BLOCKS,
  type CustomBlockKind,
  type CustomPrintBlock,
} from "@/lib/print-format-editor";

const BODY_PLACEHOLDER: Record<CustomBlockKind, string> = {
  bank: "Account title, bank, account number, IBAN",
  terms: "Payment due within 15 days. Goods once sold are not returnable.",
  signature: "Name and designation (optional)",
  text: "Anything you want printed on the invoice",
};

function newBlockId() {
  return `block-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

/** A new block that the caller appends to the template. */
export function createCustomBlock(kind: CustomBlockKind): CustomPrintBlock {
  return {
    id: newBlockId(),
    kind,
    title: CUSTOM_BLOCK_DEFAULT_TITLES[kind],
    body: "",
  };
}

/** Added blocks editor used inside the Blocks menu. */
export function AddedBlocksEditor({
  blocks,
  onAdd,
  onChange,
  onRemove,
  onMove,
}: {
  blocks: CustomPrintBlock[];
  onAdd: (kind: CustomBlockKind) => void;
  onChange: (id: string, patch: Partial<Pick<CustomPrintBlock, "title" | "body">>) => void;
  onRemove: (id: string) => void;
  onMove: (id: string, direction: -1 | 1) => void;
}) {
  const full = blocks.length >= MAX_CUSTOM_BLOCKS;

  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-muted-foreground">
        Printed below the totals. {blocks.length} of {MAX_CUSTOM_BLOCKS} added.
      </p>
      <div className="flex flex-wrap gap-1.5">
        {CUSTOM_BLOCK_KINDS.map((kind) => (
          <Button
            key={kind}
            type="button"
            variant="outline"
            size="sm"
            className="gap-1 rounded-full"
            onClick={() => onAdd(kind)}
            disabled={full}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden />
            {CUSTOM_BLOCK_LABELS[kind]}
          </Button>
        ))}
      </div>

      {blocks.length === 0 ? (
        <p className="rounded-lg border border-dashed px-3 py-3 text-center text-xs text-muted-foreground">
          No added blocks yet.
        </p>
      ) : (
        blocks.map((block, index) => (
          <div key={block.id} className="flex flex-col gap-2 rounded-lg border bg-background p-2.5">
            <div className="flex items-center gap-1">
              <span className="rounded-md bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                {CUSTOM_BLOCK_LABELS[block.kind]}
              </span>
              <div className="ml-auto flex items-center gap-0.5">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2"
                  onClick={() => onMove(block.id, -1)}
                  disabled={index === 0}
                  aria-label={`Move ${block.title} up`}
                >
                  Up
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2"
                  onClick={() => onMove(block.id, 1)}
                  disabled={index === blocks.length - 1}
                  aria-label={`Move ${block.title} down`}
                >
                  Down
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 text-destructive hover:text-destructive"
                  onClick={() => onRemove(block.id)}
                  aria-label={`Remove ${block.title}`}
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden />
                </Button>
              </div>
            </div>
            <input
              aria-label="Block heading"
              value={block.title}
              maxLength={CUSTOM_BLOCK_TITLE_MAX}
              onChange={(event) => onChange(block.id, { title: event.target.value })}
              className="h-8 rounded-md border bg-background px-2 text-sm outline-none focus:border-primary"
            />
            <textarea
              aria-label="Block text"
              value={block.body}
              rows={2}
              maxLength={CUSTOM_BLOCK_BODY_MAX}
              placeholder={BODY_PLACEHOLDER[block.kind]}
              onChange={(event) => onChange(block.id, { body: event.target.value })}
              className="rounded-md border bg-background px-2 py-1.5 text-sm outline-none focus:border-primary"
            />
          </div>
        ))
      )}
    </div>
  );
}
