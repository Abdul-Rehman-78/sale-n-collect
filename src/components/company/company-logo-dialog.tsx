"use client";

import { useRef, useState, useTransition } from "react";
import { TriangleAlert, Upload } from "lucide-react";
import { toast } from "sonner";
import { removeCompanyLogo, saveCompanyLogo } from "@/actions/company-logo";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

const MAX_BYTES = 500 * 1024;
const TYPES = ["image/png", "image/jpeg", "image/webp"];

function kb(bytes: number) {
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** Tiny stand-in for the sidebar tile and invoice header so people see where the logo lands. */
function LogoTile({ src, size }: { src: string; size: number }) {
  return (
    <span className="flex shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[var(--color-border-subtle)] bg-white" style={{ width: size, height: size }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- tenant logo is a data URL */}
      <img src={src} alt="" className="size-full object-contain p-0.5" />
    </span>
  );
}

export function CompanyLogoDialog({
  open,
  onOpenChange,
  currentLogo,
  companyName,
  onChanged,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentLogo: string | null;
  companyName: string;
  onChanged: (logo: string | null) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [picked, setPicked] = useState<{ url: string; name: string; size: number } | null>(null);
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);
  const [pending, start] = useTransition();
  const preview = picked?.url ?? currentLogo;

  function reset() {
    setPicked(null);
    setError("");
    setDragging(false);
  }

  function readFile(file: File | undefined) {
    if (!file) return;
    if (!TYPES.includes(file.type)) {
      setError("Use a PNG, JPG or WebP image.");
      return;
    }
    if (file.size > MAX_BYTES) {
      setError(`This file is ${kb(file.size)}. Choose one under 500 KB.`);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setError("");
      setPicked({ url: String(reader.result), name: file.name, size: file.size });
    };
    reader.onerror = () => setError("That file could not be read. Try another.");
    reader.readAsDataURL(file);
  }

  function save() {
    if (!picked) return;
    start(async () => {
      const result = await saveCompanyLogo(picked.url);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      onChanged(result.logoUrl);
      toast.success("Logo saved. It now shows in your sidebar.");
      reset();
      onOpenChange(false);
    });
  }

  function remove() {
    start(async () => {
      const result = await removeCompanyLogo();
      if (!result.ok) {
        setError(result.message);
        return;
      }
      onChanged(null);
      toast.success("Logo removed");
      reset();
      onOpenChange(false);
    });
  }

  return (
    <Dialog open={open} onOpenChange={(next) => { if (pending) return; if (!next) reset(); onOpenChange(next); }}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-3xl p-5 sm:max-w-[34rem] sm:p-7">
        <DialogHeader>
          <DialogTitle className="text-xl">Company logo</DialogTitle>
          <DialogDescription className="sr-only">Upload your company logo for the sidebar.</DialogDescription>
        </DialogHeader>

        <input ref={inputRef} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" aria-label="Choose logo file" onChange={(event) => { readFile(event.target.files?.[0]); event.target.value = ""; }} />

        {!preview ? (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => { event.preventDefault(); setDragging(false); readFile(event.dataTransfer.files?.[0]); }}
            className={cn(
              "flex min-h-56 w-full flex-col items-center justify-center gap-2 rounded-[22px] border-2 border-dashed border-[var(--color-border)] bg-[var(--color-field)] px-4 text-center transition-colors motion-reduce:transition-none",
              dragging && "border-[var(--color-forest)] bg-[var(--color-violet-soft)]/40",
            )}
          >
            <span className="mb-1 flex size-14 items-center justify-center rounded-full bg-[var(--color-violet-soft)] text-[var(--color-ink)]"><Upload className="size-6" strokeWidth={1.6} /></span>
            <span className="text-base font-semibold">Drop your logo here</span>
            <span className="text-sm text-muted-foreground">or <span className="font-semibold text-foreground underline">browse files</span></span>
            <span className="mt-2 text-xs text-muted-foreground">PNG, JPG or WebP · up to 500 KB</span>
          </button>
        ) : (
          <div className="space-y-5">
            <div className="flex items-center gap-5">
              <div className="flex size-36 shrink-0 items-center justify-center rounded-3xl bg-[var(--color-field)]">
                <span className="flex size-24 items-center justify-center overflow-hidden rounded-[22px] border border-[var(--color-border-subtle)] bg-white">
                  {/* eslint-disable-next-line @next/next/no-img-element -- local preview of the chosen file */}
                  <img src={preview} alt="Logo preview" className="size-full object-contain p-1" />
                </span>
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{picked ? picked.name : "Current logo"}</p>
                {picked ? <p className="mt-0.5 text-xs text-muted-foreground">{kb(picked.size)}</p> : null}
                <Button type="button" variant="outline" className="mt-3 min-h-10 rounded-full px-4" onClick={() => inputRef.current?.click()}>{picked ? "Replace" : "Change"}</Button>
              </div>
            </div>
            <div>
              <p className="mb-2 text-xs font-medium text-muted-foreground">Where it will appear</p>
              <div className="space-y-2.5">
                <div className="flex items-center gap-2.5 rounded-2xl border border-[var(--color-border-subtle)] p-3">
                  <LogoTile src={preview} size={38} />
                  <div className="min-w-0 flex-1"><p className="truncate text-xs font-semibold">{companyName}</p><p className="text-[11px] text-muted-foreground">Digital Invoicing</p></div>
                  <span className="text-xs text-muted-foreground">Sidebar</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {error ? (
          <p role="alert" className="flex items-start gap-2 rounded-2xl bg-amber-100 p-3 text-sm text-amber-900">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" />{error}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center gap-2 pt-1">
          {currentLogo && !picked ? (
            <Button type="button" variant="ghost" className="min-h-11 px-2 text-destructive hover:text-destructive" disabled={pending} onClick={remove}>Remove logo</Button>
          ) : null}
          <div className="flex-1" />
          <Button type="button" variant="outline" className="min-h-11 rounded-full px-5" disabled={pending} onClick={() => { reset(); onOpenChange(false); }}>Cancel</Button>
          {picked ? (
            <Button type="button" className="min-h-11 rounded-full px-5" disabled={pending} onClick={save}>{pending ? "Saving…" : "Save logo"}</Button>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
