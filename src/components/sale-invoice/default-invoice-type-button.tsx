"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, Star } from "lucide-react";
import { setSaleInvoiceDefaultTemplate } from "@/actions/sale-invoice-default";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

export type InvoiceTypeOption = { id: string; label: string; isDefault: boolean };

/**
 * Header button that opens a list of the sales invoice types granted to the company. The chosen type is
 * preselected on new invoices. Admins only; the server action rejects staff.
 */
export function DefaultInvoiceTypeButton({
  options,
  triggerClassName,
}: {
  options: InvoiceTypeOption[];
  triggerClassName?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const currentDefault = options.find((option) => option.isDefault)?.id ?? options[0]?.id ?? "";
  const [selected, setSelected] = useState(currentDefault);

  function handleOpenChange(next: boolean) {
    if (next) setSelected(currentDefault);
    setOpen(next);
  }

  function save() {
    if (!selected || selected === currentDefault) {
      setOpen(false);
      return;
    }
    startTransition(async () => {
      const result = await setSaleInvoiceDefaultTemplate(selected);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success("Default invoice type updated.");
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        className={cn(
          "text-muted-foreground hover:text-foreground h-9 gap-1.5 rounded-full px-2.5 text-[13px] font-medium",
          triggerClassName,
        )}
        onClick={() => handleOpenChange(true)}
      >
        <Star className="size-4" aria-hidden />
        Default
      </Button>
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent className="gap-0 rounded-[24px] p-0 sm:max-w-[440px]">
          <div className="border-b px-5 py-4">
            <DialogTitle className="text-[16px] font-semibold">Default invoice type</DialogTitle>
            <DialogDescription className="text-muted-foreground mt-0.5 text-[13px]">
              This type is selected when you create a new invoice.
            </DialogDescription>
          </div>
          <div className="flex flex-col gap-2 px-5 py-4" role="listbox" aria-label="Invoice types">
            {options.map((option) => {
              const active = option.id === selected;
              return (
                <button
                  key={option.id}
                  type="button"
                  role="option"
                  aria-selected={active}
                  disabled={pending}
                  onClick={() => setSelected(option.id)}
                  className={cn(
                    "flex min-h-11 items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-left text-sm font-medium transition-colors",
                    active ? "border-foreground/30 bg-[var(--color-violet-soft)]" : "hover:bg-muted",
                  )}
                >
                  <span>
                    {option.label}
                    {option.isDefault ? (
                      <span className="text-muted-foreground ml-2 text-[11px] font-normal">Current default</span>
                    ) : null}
                  </span>
                  {active ? <Check className="size-4 shrink-0" aria-hidden /> : null}
                </button>
              );
            })}
          </div>
          <div className="flex justify-end gap-2 border-t px-5 py-3">
            <Button type="button" variant="outline" className="h-10 rounded-full px-4" onClick={() => setOpen(false)} disabled={pending}>
              Cancel
            </Button>
            <Button type="button" className="h-10 rounded-full px-5" onClick={save} disabled={pending || selected === currentDefault}>
              {pending ? "Saving…" : "Save default"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
