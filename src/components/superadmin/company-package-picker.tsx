"use client";

import { WHATSAPP_CHANNEL_ENABLED } from "@/components/document-send/send-channel";
import { useState } from "react";
import { Check, Layers3, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { companyPackagePolicies, detectCompanyPackage, type CompanyPackage } from "@/lib/permissions/company-packages";

export function CompanyPackagePicker({ policies, pending, onApply }: {
  policies: Record<string, boolean>;
  pending: boolean;
  onApply: (patch: Record<string, boolean>) => Promise<boolean>;
}) {
  const current = detectCompanyPackage(policies);
  const [selected, setSelected] = useState<CompanyPackage | null>(current === "custom" ? null : current);
  const [inbox, setInbox] = useState(Boolean(policies["whatsapp.inbox.view"]));
  const [billing, setBilling] = useState(Boolean(policies["collections.whatsapp.view"]));
  const patch = selected ? companyPackagePolicies(selected, { inbox, billing }) : null;
  const changed = patch && Object.entries(patch).some(([key, enabled]) => Boolean(policies[key]) !== enabled);

  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="text-sm font-semibold">Company package</h3>
      <span className="rounded-full bg-muted px-3 py-1 text-xs text-muted-foreground">Current: {current === "custom" ? "Custom" : current === "basic" ? "Basic" : "Premium"}</span>
    </div>
    <div role="group" aria-label="Company package" className="grid gap-3 md:grid-cols-2">
      {([{ id: "basic", title: "Basic", icon: Layers3, description: "Dashboard, Settings, Purchases, Sales and Inventory." },
        { id: "premium", title: "Premium", icon: Sparkles, description: "Everything in Basic, plus Collections and optional WhatsApp tools." }] as const).map(({ id, title, icon: Icon, description }) =>
        <button key={id} type="button" aria-pressed={selected === id} disabled={pending} onClick={() => setSelected(id)}
          className={cn("min-h-28 rounded-[var(--radius-card)] border p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50", selected === id ? "border-primary bg-primary/5" : "border-[var(--color-border-subtle)] bg-card hover:bg-muted/50")}>
          <span className="flex items-center gap-2"><Icon className="size-5" /><span className="flex-1 font-semibold">{title}</span>{selected === id && <Check className="size-4" />}</span>
          <span className="mt-2 block text-sm text-muted-foreground">{description}</span>
        </button>)}
    </div>
    {WHATSAPP_CHANNEL_ENABLED && selected === "premium" && <fieldset disabled={pending} className="rounded-2xl border border-[var(--color-border-subtle)] px-4 py-2">
      <legend className="px-1 text-xs font-medium text-muted-foreground">Optional WhatsApp tools</legend>
      {([{ label: "WhatsApp Inbox", detail: "Receive and reply to customer messages", checked: inbox, set: setInbox },
        { label: "WhatsApp & Email Billing", detail: "Send Collections billing reminders", checked: billing, set: setBilling }]).map((option) =>
        <label key={option.label} className="flex min-h-14 cursor-pointer items-center justify-between gap-3 py-2">
          <span><span className="block text-sm font-medium">{option.label}</span><span className="block text-xs text-muted-foreground">{option.detail}</span></span>
          <input type="checkbox" className="size-5 shrink-0 accent-primary" checked={option.checked} onChange={(event) => option.set(event.target.checked)} />
        </label>)}
    </fieldset>}
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-xs text-muted-foreground">Applying replaces company module access. Staff assignments stay unchanged.</p>
      <Button disabled={pending || !changed} className="min-h-11 shrink-0" onClick={() => { if (patch) void onApply(patch); }}>{pending ? "Saving…" : "Apply package"}</Button>
    </div>
  </div>;
}
