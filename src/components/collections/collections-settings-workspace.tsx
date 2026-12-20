"use client";

import { WHATSAPP_CHANNEL_ENABLED } from "@/components/document-send/send-channel";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { updateCollectionsSettings } from "@/actions/collections";
import type { CollectionsSettings } from "@/lib/collections/settings";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

export function CollectionsSettingsWorkspace({
  initialSettings,
  canUpdate,
}: {
  initialSettings: CollectionsSettings;
  canUpdate: boolean;
}) {
  const [settings, setSettings] = useState(initialSettings);
  const [pending, startTransition] = useTransition();

  function save() {
    startTransition(async () => {
      const res = await updateCollectionsSettings(settings);
      if (res.ok) toast.success(res.message);
      else toast.error(res.message);
    });
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6 pb-8">
      <p className="text-sm text-muted-foreground">Numbering, due dates, and message templates for payment requests (separate from sale invoice email).</p>

      <section className="space-y-3 rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card p-5">
        <h2 className="text-sm font-semibold">Numbering</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-xs font-medium text-muted-foreground">
            Receivable reference prefix
            <Input
              className="mt-1"
              value={settings.referencePrefix}
              disabled={!canUpdate}
              onChange={(e) => setSettings((s) => ({ ...s, referencePrefix: e.target.value }))}
            />
          </label>
          <label className="text-xs font-medium text-muted-foreground">
            Collection invoice prefix
            <Input
              className="mt-1"
              value={settings.invoicePrefix}
              disabled={!canUpdate}
              onChange={(e) => setSettings((s) => ({ ...s, invoicePrefix: e.target.value }))}
            />
          </label>
          <label className="text-xs font-medium text-muted-foreground sm:col-span-2">
            Default due days (from create / import)
            <Input
              type="number"
              className="mt-1 w-32"
              value={settings.defaultDueDays}
              disabled={!canUpdate}
              onChange={(e) => setSettings((s) => ({ ...s, defaultDueDays: Number(e.target.value) }))}
            />
          </label>
        </div>
      </section>

      <section className="space-y-3 rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card p-5">
        <h2 className="text-sm font-semibold">Dispatch templates</h2>
        <p className="text-xs text-muted-foreground">
          Placeholders: {"{{party_name}}"}, {"{{amount}}"}, {"{{invoice_no}}"}, {"{{due_date}}"}, {"{{company_name}}"}, {"{{reference}}"}
        </p>
        <label className="block text-xs font-medium text-muted-foreground">
          Email subject
          <Input
            className="mt-1"
            value={settings.emailSubjectTemplate}
            disabled={!canUpdate}
            onChange={(e) => setSettings((s) => ({ ...s, emailSubjectTemplate: e.target.value }))}
          />
        </label>
        <label className="block text-xs font-medium text-muted-foreground">
          Email body
          <Textarea
            className="mt-1"
            rows={4}
            value={settings.emailBodyTemplate}
            disabled={!canUpdate}
            onChange={(e) => setSettings((s) => ({ ...s, emailBodyTemplate: e.target.value }))}
          />
        </label>
        {WHATSAPP_CHANNEL_ENABLED && (
        <label className="block text-xs font-medium text-muted-foreground">
          WhatsApp body
          <Textarea
            className="mt-1"
            rows={2}
            value={settings.whatsappBodyTemplate}
            disabled={!canUpdate}
            onChange={(e) => setSettings((s) => ({ ...s, whatsappBodyTemplate: e.target.value }))}
          />
        </label>
        )}
      </section>

      <section className="space-y-2 rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card p-5">
        <h2 className="text-sm font-semibold">Staff rules</h2>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="size-4 accent-[var(--color-forest)]"
            checked={settings.staffCanImport}
            disabled={!canUpdate}
            onChange={(e) => setSettings((s) => ({ ...s, staffCanImport: e.target.checked }))}
          />
          Staff can commit CSV imports
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="size-4 accent-[var(--color-forest)]"
            checked={settings.staffCanDelete}
            disabled={!canUpdate}
            onChange={(e) => setSettings((s) => ({ ...s, staffCanDelete: e.target.checked }))}
          />
          Staff can delete receivables
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="size-4 accent-[var(--color-forest)]"
            checked={settings.requireReasonOnBackwardMove}
            disabled={!canUpdate}
            onChange={(e) => setSettings((s) => ({ ...s, requireReasonOnBackwardMove: e.target.checked }))}
          />
          Require reason when moving cards backwards
        </label>
      </section>

      {canUpdate ? (
        <Button onClick={save} disabled={pending}>{pending ? "Saving…" : "Save settings"}</Button>
      ) : (
        <p className="text-sm text-muted-foreground">Only company admins can change these settings.</p>
      )}
    </div>
  );
}
