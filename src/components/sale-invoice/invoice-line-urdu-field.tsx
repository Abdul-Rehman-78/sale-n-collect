"use client";

import { useState, useTransition } from "react";

import { Spinner } from "@/components/ui/spinner";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { lineUrduSubtitle } from "@/lib/document-locale-copy";
import { translateDisplayName } from "@/actions/name-translation";
import { cn } from "@/lib/utils";

export function InvoiceLineUrduField({
  locale,
  description,
  descriptionUr,
  onSetUrdu,
  className,
}: {
  locale: string;
  description: string;
  descriptionUr?: string;
  onSetUrdu: (text: string) => void;
  className?: string;
}) {
  const subtitle = lineUrduSubtitle(descriptionUr, locale);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(descriptionUr ?? "");
  const [pending, start] = useTransition();

  if (locale !== "ur-ar") return null;

  function openEditor() {
    setDraft(descriptionUr ?? "");
    setOpen(true);
  }

  function saveDraft() {
    onSetUrdu(draft);
    setOpen(false);
  }

  function runTranslate() {
    const source = description.trim();
    if (!source) return;
    start(async () => {
      const result = await translateDisplayName({ sourceText: source, entityKind: "item" });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setDraft(result.text);
      onSetUrdu(result.text);
      setOpen(true);
    });
  }

  return (
    <div className={cn("mt-1 min-w-0", className)}>
      {subtitle ? (
        <p
          className="line-clamp-2 text-xs leading-snug text-muted-foreground"
          dir="rtl"
          lang="ur"
        >
          {subtitle}
        </p>
      ) : null}
      {!open ? (
        <Button
          type="button"
          variant="link"
          className="h-auto px-0 py-0.5 text-xs font-normal text-muted-foreground"
          onClick={openEditor}
        >
          اردو
        </Button>
      ) : (
        <div className="mt-1 flex min-w-0 flex-col gap-1.5">
          <Input
            value={draft}
            dir="auto"
            lang="ur"
            aria-label="Urdu item name"
            className="h-8 text-xs"
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                saveDraft();
              }
            }}
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" variant="secondary" className="h-7 text-xs" onClick={saveDraft}>
              محفوظ
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 text-xs"
              disabled={pending || !description.trim()}
              onClick={runTranslate}
            >
              {pending ? <Spinner className="size-3.5" aria-hidden /> : null}
              ترجمہ
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 text-xs"
              onClick={() => setOpen(false)}
            >
              بند
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
