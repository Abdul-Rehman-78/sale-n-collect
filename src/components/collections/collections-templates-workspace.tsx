"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  deleteCollectionTemplate,
  restoreRemovedCollectionTemplates,
  saveBillTypeTemplateDefaults,
  saveCollectionInvoiceBranding,
} from "@/actions/collections-invoices";
import { AppHeaderSlot } from "@/components/app-header-slot";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { SlidingTabsList, SlidingTabsTrigger, Tabs } from "@/components/ui/tabs";
import { templateForBillType, type BillTypeTemplateDefaults } from "@/lib/collections/bill-type-templates";
import type { ReceivableBillColumn } from "@/lib/collections/receivable-party-groups";
import type { TemplateOption } from "@/actions/collections-invoices";
import { CollectionInvoicePreview } from "@/components/collections/collection-invoice-preview";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  COLLECTION_LOGO_MAX_BYTES,
  emptyCollectionInvoiceBranding,
  type CollectionCustomizationStore,
  type CollectionInvoiceBranding,
  type CollectionTemplateTitles,
} from "@/lib/collections/template-customization";
import { SYSTEM_COLLECTION_TEMPLATES } from "@/lib/collections/templates";
import { ReceivableSettingsPanel } from "@/components/collections/receivable-settings-panel";
import type { ReceivableSettings } from "@/lib/collections/receivable-settings";

type TemplatesTab = "templates" | "branding" | "defaults";

const TABS: { id: TemplatesTab; label: string; short: string }[] = [
  { id: "templates", label: "Templates", short: "Templates" },
  { id: "branding", label: "Branding", short: "Branding" },
  { id: "defaults", label: "New-receivable defaults", short: "Defaults" },
];

export type CollectionTemplateCompanyDefaults = {
  bankDetails?: string;
  name: string;
  address: string;
  phone: string;
};

function structureTitle(template: TemplateOption): string {
  return (
    SYSTEM_COLLECTION_TEMPLATES.find((s) => s.id === template.id || s.type === template.type)?.titleText ??
    "INVOICE"
  );
}

function defaultBranding(company: CollectionTemplateCompanyDefaults): CollectionInvoiceBranding {
  return {
    ...emptyCollectionInvoiceBranding(),
    address: company.address,
    phone: company.phone,
    footerText: "This is a system generated payment document.",
  };
}

export function CollectionsTemplatesWorkspace({
  initialTemplates: serverTemplates,
  savedCustomizations,
  company,
  canManage,
  flyerHtml,
  receivableSettings,
  billTypes,
  billTypeDefaults,
  removedCount,
}: {
  removedCount: number;
  billTypes: ReceivableBillColumn[];
  billTypeDefaults: BillTypeTemplateDefaults;
  initialTemplates: TemplateOption[];
  savedCustomizations: CollectionCustomizationStore;
  company: CollectionTemplateCompanyDefaults;
  canManage: boolean;
  flyerHtml: string | null;
  receivableSettings: ReceivableSettings;
}) {
  // Fill any missing field (older saved records predate secondaryPhone) so inputs stay controlled.
  const initialBranding: CollectionInvoiceBranding = {
    ...emptyCollectionInvoiceBranding(),
    ...(savedCustomizations.saved ? savedCustomizations.branding : defaultBranding(company)),
  };
  const router = useRouter();
  const [removedIds, setRemovedIds] = useState<string[]>([]);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const initialTemplates = serverTemplates.filter((t) => !removedIds.includes(t.id));
  const [tab, setTab] = useState<TemplatesTab>("templates");
  const [selectedId, setSelectedId] = useState(initialTemplates[0]?.id ?? "");
  const [branding, setBranding] = useState<CollectionInvoiceBranding>(initialBranding);
  const [savedBranding, setSavedBranding] = useState<CollectionInvoiceBranding>(initialBranding);
  const [titles] = useState<CollectionTemplateTitles>(savedCustomizations.titles);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const dirty = JSON.stringify(branding) !== JSON.stringify(savedBranding);

  const selected = initialTemplates.find((t) => t.id === selectedId) ?? initialTemplates[0] ?? null;
  const documentTitle = selected ? (titles[selected.id] ?? structureTitle(selected)) : "";

  const activeTemplates = initialTemplates.filter((t) => t.isActive);
  const fallbackTemplateId = activeTemplates.find((t) => t.isDefault)?.id ?? activeTemplates[0]?.id ?? "";
  const [billDefaults, setBillDefaults] = useState<BillTypeTemplateDefaults>(billTypeDefaults);
  const [billSaved, setBillSaved] = useState(true);
  const [savingBillDefaults, setSavingBillDefaults] = useState(false);

  /** What a bill type uses right now: the company's choice, else the built-in match, else the company default. */
  function shownDefault(billTypeId: string): string {
    return templateForBillType(billDefaults, billTypeId, activeTemplates) || fallbackTemplateId;
  }

  async function saveBillDefaults() {
    if (!canManage || savingBillDefaults) return;
    // Every listed bill type is saved with what the dropdown shows, so the choice is explicit and stable.
    const payload: BillTypeTemplateDefaults = {};
    for (const type of billTypes) payload[type.id] = shownDefault(type.id);
    setSavingBillDefaults(true);
    try {
      const result = await saveBillTypeTemplateDefaults(payload);
      if (!result.ok) { toast.error(result.message); return; }
      setBillDefaults(result.defaults ?? payload);
      setBillSaved(true);
      toast.success(result.message);
    } catch {
      toast.error("Could not save the defaults. Please try again.");
    } finally {
      setSavingBillDefaults(false);
    }
  }

  async function removeTemplate(id: string) {
    if (!canManage || removingId) return;
    setRemovingId(id);
    try {
      const result = await deleteCollectionTemplate(id);
      if (!result.ok) { toast.error(result.message); return; }
      setRemovedIds((current) => [...current, id]);
      setBillDefaults((current) => Object.fromEntries(Object.entries(current).filter(([, value]) => value !== id)));
      if (selectedId === id) setSelectedId("");
      toast.success(result.message);
      router.refresh();
    } catch {
      toast.error("Could not remove the template. Please try again.");
    } finally {
      setRemovingId(null);
      setConfirmRemoveId(null);
    }
  }

  async function restoreRemoved() {
    const result = await restoreRemovedCollectionTemplates();
    if (!result.ok) { toast.error(result.message); return; }
    setRemovedIds([]);
    toast.success(result.message);
    router.refresh();
  }

  function renderPreview() {
    if (!selected) return null;
    return (
      <CollectionInvoicePreview
        templateId={selected.id}
        templateType={selected.type}
        layout={company.bankDetails ? { ...selected.layout, bankDetails: company.bankDetails, showBankDetails: true } : selected.layout}
        branding={branding}
        titleText={documentTitle}
        companyName={company.name}
        flyerHtml={flyerHtml}
      />
    );
  }

  function updateBranding(partial: Partial<CollectionInvoiceBranding>) {
    if (!canManage) return;
    setSaveError(null);
    setBranding((current) => ({ ...current, ...partial }));
  }

  async function saveBranding() {
    if (!canManage || saving || !dirty) return;
    const snapshot = branding;
    setSaving(true);
    setSaveError(null);
    try {
      const res = await saveCollectionInvoiceBranding(snapshot);
      if (!res.ok) {
        setSaveError(res.message);
        return;
      }
      setSavedBranding(snapshot);
    } catch {
      setSaveError("Could not save customization.");
    } finally {
      setSaving(false);
    }
  }

  function readLogo(file: File | undefined) {
    if (!file || !canManage) return;
    const allowed = ["image/png", "image/jpeg", "image/webp", "image/svg+xml"];
    if (!allowed.includes(file.type)) {
      toast.error("Upload a PNG, JPG, WebP, or SVG logo.");
      return;
    }
    if (file.size > COLLECTION_LOGO_MAX_BYTES) {
      toast.error("Logo must be 500 KB or smaller.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") updateBranding({ logoDataUrl: reader.result });
    };
    reader.readAsDataURL(file);
  }

  const cardCls = "rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card";
  const fieldLabel = "block text-xs font-medium text-muted-foreground";

  return (
    <Tabs
      value={tab}
      onValueChange={(value) => setTab(value as TemplatesTab)}
      className="erp-english-only-pane min-w-0 gap-5 pb-8"
      dir="ltr"
      lang="en"
    >
      {/* Desktop: section tabs sit in the app header beside the breadcrumb, same segmented pill as WhatsApp billing. */}
      <AppHeaderSlot>
        <SlidingTabsList
          value={tab}
          aria-label="Template sections"
          indicatorClassName="hidden"
          className="grid h-auto! w-auto gap-1 rounded-2xl bg-card"
          style={{ gridTemplateColumns: `repeat(${TABS.length}, minmax(0, 1fr))` }}
        >
          {TABS.map(({ id, label, short }) => (
            <SlidingTabsTrigger
              key={id}
              value={id}
              className="h-9! min-h-9! min-w-0 cursor-pointer rounded-xl border-2 border-transparent bg-clip-padding px-2 text-xs leading-none font-medium hover:bg-muted sm:px-4 md:text-sm data-active:bg-[var(--color-violet-soft)] data-active:text-[var(--color-ink-solid)]!"
            >
              <span className="max-xl:hidden">{label}</span>
              <span className="xl:hidden">{short}</span>
            </SlidingTabsTrigger>
          ))}
        </SlidingTabsList>
      </AppHeaderSlot>

      {/* Phone: the tabs stay in the page body. */}
      <div className="md:hidden">
        <SlidingTabsList
          value={tab}
          aria-label="Template sections"
          indicatorClassName="bg-[var(--color-violet-soft)] shadow-none"
          className="grid h-auto! w-full gap-1 rounded-2xl bg-card p-1"
          style={{ gridTemplateColumns: `repeat(${TABS.length}, minmax(0, 1fr))` }}
        >
          {TABS.map(({ id, short }) => (
            <SlidingTabsTrigger
              key={id}
              value={id}
              className="h-11! min-h-11 min-w-0 rounded-xl px-2 text-[12px] font-medium data-active:text-[var(--color-ink-solid)]!"
            >
              {short}
            </SlidingTabsTrigger>
          ))}
        </SlidingTabsList>
      </div>

      {tab === "templates" ? (
        <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)] lg:items-start">
          <div className="space-y-3 lg:sticky lg:top-4">
            <div className={`${cardCls} flex items-center gap-3 p-3.5`}>
              {branding.logoDataUrl ? (
                <img src={branding.logoDataUrl} alt="" className="size-11 shrink-0 rounded-xl border border-[var(--color-border-subtle)] bg-muted/30 object-contain p-1" />
              ) : (
                <span className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-[var(--color-border-subtle)] bg-muted/30 text-sm font-semibold">
                  {(company.name || "?").slice(0, 1)}
                </span>
              )}
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">Branding on all {initialTemplates.length}</p>
                <p className="truncate text-xs text-muted-foreground">Logo · phones · address · footer</p>
              </div>
              <button type="button" suppressHydrationWarning onClick={() => setTab("branding")} className="min-h-11 px-1 text-sm font-semibold underline underline-offset-4">
                Edit
              </button>
            </div>

            <div className={`${cardCls} space-y-1 p-2`}>
              <p className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Layouts</p>
              {initialTemplates.map((t) => {
                const usedBy = billTypes.filter((type) => shownDefault(type.id) === t.id);
                const confirming = confirmRemoveId === t.id;
                return (
                  <div
                    key={t.id}
                    className={`flex items-center gap-1 rounded-2xl transition-colors ${
                      selected?.id === t.id ? "bg-[var(--color-violet-soft)]" : "hover:bg-muted/60"
                    }`}
                  >
                    <button
                      type="button"
                      suppressHydrationWarning
                      aria-pressed={selected?.id === t.id}
                      onClick={() => setSelectedId(t.id)}
                      className="flex min-h-16 min-w-0 flex-1 items-center gap-3 rounded-2xl px-3 py-2 text-left"
                    >
                      <span aria-hidden className="flex h-14 w-11 shrink-0 flex-col gap-[3px] overflow-hidden rounded-md border border-[var(--color-border-subtle)] bg-background p-[5px]">
                        <span className="h-[5px] w-full rounded-sm bg-[var(--color-forest)]" />
                        <span className="h-[3px] w-3/5 rounded-sm bg-border" />
                        <span className="mt-1 h-[3px] w-full rounded-sm bg-muted" />
                        <span className="h-[3px] w-full rounded-sm bg-muted" />
                        <span className="h-[3px] w-full rounded-sm bg-muted" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold">{t.name}</span>
                        <span className="block text-xs leading-snug text-muted-foreground">{t.description}</span>
                        {usedBy.length > 0 ? (
                          <span className="mt-1 flex flex-wrap gap-1">
                            {usedBy.map((type) => (
                              <span key={type.id} className="rounded-full bg-[var(--color-lime,#DDF26B)] px-2 py-0.5 text-[10px] font-semibold text-[#2B3300]">
                                Default · {type.label}
                              </span>
                            ))}
                          </span>
                        ) : null}
                      </span>
                    </button>
                    {canManage && initialTemplates.length > 1 ? (
                      confirming ? (
                        <span className="flex shrink-0 items-center gap-1 pr-2">
                          <Button type="button" size="sm" variant="destructive" className="min-h-9 rounded-lg px-2.5 text-xs" disabled={removingId === t.id} onClick={() => void removeTemplate(t.id)}>
                            {removingId === t.id ? "Removing…" : "Remove"}
                          </Button>
                          <Button type="button" size="sm" variant="outline" className="min-h-9 rounded-lg px-2.5 text-xs" disabled={removingId === t.id} onClick={() => setConfirmRemoveId(null)}>
                            Cancel
                          </Button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          suppressHydrationWarning
                          aria-label={`Remove ${t.name}`}
                          title="Remove template"
                          onClick={() => setConfirmRemoveId(t.id)}
                          className="mr-1 flex size-11 shrink-0 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                        >
                          <Trash2 className="size-4" aria-hidden />
                        </button>
                      )
                    ) : null}
                  </div>
                );
              })}
              {canManage && (removedCount > 0 || removedIds.length > 0) ? (
                <button type="button" suppressHydrationWarning onClick={() => void restoreRemoved()} className="min-h-11 w-full px-3 text-left text-xs font-semibold text-muted-foreground underline underline-offset-4">
                  Restore removed layouts
                </button>
              ) : null}
            </div>
            {billTypes.length > 1 ? (
              <div className={`${cardCls} space-y-3 p-4`}>
                <div>
                  <p className="text-sm font-semibold">Default layout per bill type</p>
                  <p className="text-xs text-muted-foreground">Each company starts with the matching layout; change it here.</p>
                </div>
                <div className="space-y-2.5">
                  {billTypes.map((type) => (
                    <div key={type.id} className="flex items-center justify-between gap-3">
                      <span className="min-w-0 truncate text-sm font-medium">{type.label}</span>
                      <ErpDropdown
                        value={shownDefault(type.id)}
                        options={activeTemplates.map((t) => ({ value: t.id, label: t.name }))}
                        onChange={(value) => { setBillDefaults((current) => ({ ...current, [type.id]: value })); setBillSaved(false); }}
                        disabled={!canManage || savingBillDefaults}
                        matchTriggerWidth
                        aria-label={`Default layout for ${type.label}`}
                        className="h-11 w-44 shrink-0 rounded-xl"
                      />
                    </div>
                  ))}
                </div>
                {canManage ? (
                  <Button type="button" className="min-h-11 w-full rounded-xl" disabled={savingBillDefaults || billSaved} onClick={() => void saveBillDefaults()}>
                    {savingBillDefaults ? "Saving…" : billSaved ? "Saved" : "Save defaults"}
                  </Button>
                ) : null}
              </div>
            ) : null}
            {!canManage ? (
              <p className="px-2 text-xs text-muted-foreground">
                Staff can select templates when generating invoices; admins manage branding here.
              </p>
            ) : null}
          </div>

          {selected ? (
            <div className={`${cardCls} min-w-0 space-y-3 p-4 md:p-5`}>
              <div>
                <h2 className="text-lg font-semibold">{selected.name}</h2>
                <p className="text-sm text-muted-foreground">{selected.description}</p>
              </div>
              {renderPreview()}
            </div>
          ) : null}
        </div>
      ) : null}

      {tab === "branding" ? (
        <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,460px)_minmax(0,1fr)] lg:items-start">
          <div className="space-y-4">
            <section className={`${cardCls} space-y-3 p-4 md:p-5`}>
              <h2 className="text-base font-semibold">Logo</h2>
              <div className="flex flex-wrap items-center gap-4">
                <div className="flex h-20 w-28 shrink-0 items-center justify-center rounded-2xl border border-[var(--color-border-subtle)] bg-muted/30">
                  {branding.logoDataUrl ? (
                    <img src={branding.logoDataUrl} alt="Company logo" className="max-h-16 max-w-24 object-contain" />
                  ) : (
                    <span className="px-2 text-center text-xs text-muted-foreground">No logo</span>
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-2">
                  <Input
                    id="collection-template-logo"
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/svg+xml"
                    disabled={!canManage}
                    aria-label="Logo file"
                    onChange={(e) => {
                      readLogo(e.target.files?.[0]);
                      e.target.value = "";
                    }}
                  />
                  <p className="text-xs text-muted-foreground">PNG, JPG, WebP or SVG · max 500 KB</p>
                  {branding.logoDataUrl && canManage ? (
                    <Button type="button" variant="outline" size="sm" className="max-md:min-h-11" onClick={() => updateBranding({ logoDataUrl: "" })}>
                      Remove logo
                    </Button>
                  ) : null}
                </div>
              </div>
            </section>

            <section className={`${cardCls} space-y-4 p-4 md:p-5`}>
              <div>
                <h2 className="text-base font-semibold">Contact</h2>
                <p className="text-xs text-muted-foreground">Numbers become tap-to-WhatsApp links on the invoice.</p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className={fieldLabel}>
                  Phone
                  <Input className="mt-1" value={branding.phone ?? ""} disabled={!canManage} inputMode="tel" aria-label="Phone" onChange={(e) => updateBranding({ phone: e.target.value })} />
                </label>
                <label className={fieldLabel}>
                  Secondary number
                  <Input className="mt-1" value={branding.secondaryPhone ?? ""} disabled={!canManage} inputMode="tel" aria-label="Secondary number" onChange={(e) => updateBranding({ secondaryPhone: e.target.value })} />
                </label>
              </div>
              <label className={fieldLabel}>
                Address
                <Textarea className="mt-1" rows={3} value={branding.address ?? ""} disabled={!canManage} aria-label="Address" onChange={(e) => updateBranding({ address: e.target.value })} />
              </label>
            </section>

            <section className={`${cardCls} space-y-3 p-4 md:p-5`}>
              <h2 className="text-base font-semibold">Footer</h2>
              <label className={fieldLabel}>
                Footer text
                <Textarea className="mt-1" rows={2} value={branding.footerText ?? ""} disabled={!canManage} aria-label="Footer text" onChange={(e) => updateBranding({ footerText: e.target.value })} />
              </label>
            </section>

            <div className={`${cardCls} flex flex-wrap items-center justify-between gap-3 px-4 py-3 md:px-5`}>
              <p
                className={`text-sm font-semibold ${dirty ? "text-amber-700 dark:text-amber-400" : "text-[var(--color-forest)] dark:text-foreground"}`}
                data-testid="collection-customization-status"
              >
                {saveError ? <span className="text-destructive" data-testid="collection-customization-error">{saveError}</span> : dirty ? "Unsaved changes" : "All changes saved"}
              </p>
              <div className="flex gap-2 max-sm:w-full">
                <Button type="button" variant="outline" className="max-md:min-h-11 max-sm:flex-1" disabled={!dirty || saving} onClick={() => { setBranding(savedBranding); setSaveError(null); }}>
                  Discard
                </Button>
                <Button type="button" className="max-md:min-h-11 max-sm:flex-1" onClick={saveBranding} disabled={saving || !canManage || !dirty}>
                  {saving ? "Saving…" : "Save branding"}
                </Button>
              </div>
            </div>
          </div>

          <div className={`${cardCls} min-w-0 space-y-3 p-4 md:p-5 lg:sticky lg:top-4`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="text-base font-semibold">Live preview</h2>
                {selected ? <span className="rounded-full bg-[var(--color-lime,#DDF26B)] px-2.5 py-0.5 text-xs font-semibold text-[#2B3300]">{selected.name}</span> : null}
              </div>
              <button type="button" suppressHydrationWarning onClick={() => setTab("templates")} className="min-h-11 text-sm font-semibold underline underline-offset-4">
                Compare other layouts
              </button>
            </div>
            {renderPreview()}
          </div>
        </div>
      ) : null}

      {tab === "defaults" ? (
        <ReceivableSettingsPanel saved={receivableSettings} canManage={canManage} onSaved={() => undefined} />
      ) : null}
    </Tabs>
  );
}
