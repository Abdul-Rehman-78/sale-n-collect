"use client";

import { useRef, useState, useTransition } from "react";
import { Plus, Trash2, Upload } from "lucide-react";
import {
  deletePrintFormatTemplate,
  getPrintFormatTemplate,
  removeInvoiceLogo,
  saveDefaultPrintTemplate,
  savePrintFormatSettings,
  savePrintFormatTemplate,
} from "@/actions/print-formats";
import { DocumentPrintView } from "@/components/document-print-view";
import { PrintPreviewShell } from "@/components/print-preview-shell";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { AddedBlocksEditor, createCustomBlock } from "@/components/print-controls-header";
import { PrintEditorShell, SegmentedControl, SwitchRow, type EditorSection } from "@/components/print-editor-shell";
import { useI18n } from "@/components/language-provider";
import { useReportPrintDirty } from "@/components/print-formats/invoice-type-tabs";
import { STANDARD_INVOICE_TEMPLATE_ID } from "@/lib/invoice-templates/registry";
import {
  DEFAULT_BLOCK_STYLES,
  DEFAULT_HEADER_OFFSETS,
  NOTES_SUGGESTIONS,
  type HeaderOffset,
  type HeaderOffsets,
} from "@/lib/print-format-editor";
import {
  buildPrintFormatTemplateBody,
  MAX_CUSTOM_BLOCKS,
  type CustomBlockKind,
  type CustomPrintBlock,
  type PrintFormatToggleKey,
  FBR_ALIGN_LABELS,
  MAX_LOGO_SIZE,
  MIN_LOGO_SIZE,
  type FbrBlockAlign,
  type LogoPosition,
  type PrintFormatOptions,
  type PrintFormatTemplateSummary,
  type InvoiceFooter,
  FOOTER_MAX_LENGTH,
} from "@/lib/print-format-editor";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import "@/styles/invoice-print.css";
import { formatPhoneInputAsYouType } from "@/lib/phone";

type PreviewProps = React.ComponentProps<typeof DocumentPrintView>;

const FIELD_TOGGLES: { key: PrintFormatToggleKey; label: string; description: string }[] = [
  { key: "showPoNo", label: "PO no", description: "Show purchase order number on the invoice header." },
  { key: "showDeliveryChallanNo", label: "Delivery challan no", description: "Show delivery challan number on the invoice header." },
  { key: "showSellerAddress", label: "Seller address", description: "Show seller address in the seller information block." },
  { key: "showBuyerAddress", label: "Buyer address", description: "Show buyer address in the buyer information block." },
  { key: "showNtn", label: "NTN", description: "Show the company NTN row in the invoice header. Appears only when an NTN is saved in company details." },
  { key: "showStrn", label: "STRN", description: "Show the company STRN row in the invoice header. Appears only when an STRN is saved in company details." },
];

const LINE_ITEM_TOGGLES: { key: PrintFormatToggleKey; label: string; description: string }[] = [
  {
    key: "showLineSalesTax",
    label: "Sales tax (line table)",
    description: "Show the Sales Tax column on each line in the item table. Totals below the table are unchanged.",
  },
  {
    key: "showLineFurtherTax",
    label: "Further tax (line table)",
    description: "Show the Further Tax column on each line in the item table. Totals below the table are unchanged.",
  },
];

const FBR_ALIGNS: FbrBlockAlign[] = ["left", "center", "right"];

export function PrintFormatsSettings({
  logoUrl,
  logoPosition: initialLogoPosition,
  logoSize: initialLogoSize,
  fbrAlign: initialFbrAlign,
  printOptions: initialPrintOptions,
  notesLabel: initialNotesLabel,
  templates: initialTemplates,
  defaultTemplateId: initialDefaultTemplateId,
  footer: initialFooter,
  preview,
}: {
  footer: InvoiceFooter;
  logoUrl: string | null;
  logoPosition: LogoPosition;
  logoSize: number;
  fbrAlign: FbrBlockAlign;
  printOptions: PrintFormatOptions;
  notesLabel: string;
  templates: PrintFormatTemplateSummary[];
  defaultTemplateId: string | null;
  preview: PreviewProps;
}) {
  const { t } = useI18n();
  const fileRef = useRef<HTMLInputElement>(null);
  const [previewLogo, setPreviewLogo] = useState(logoUrl);
  const [logoPosition, setLogoPosition] = useState<LogoPosition>(initialLogoPosition);
  const [logoSize, setLogoSize] = useState(initialLogoSize);
  const [fbrAlign, setFbrAlign] = useState<FbrBlockAlign>(initialFbrAlign);
  const [printOptions, setPrintOptions] = useState<PrintFormatOptions>(initialPrintOptions);
  const [notesLabel, setNotesLabel] = useState(initialNotesLabel);
  const [footer, setFooter] = useState<InvoiceFooter>(initialFooter);
  const [templateName, setTemplateName] = useState("");
  const [loadedId, setLoadedId] = useState("");
  const [naming, setNaming] = useState(false);
  const [templateError, setTemplateError] = useState<string | null>(null);
  const [templates, setTemplates] = useState(initialTemplates);
  const [defaultTemplateId, setDefaultTemplateId] = useState(initialDefaultTemplateId || "");
  const [pending, startTransition] = useTransition();

  type SavedPrintFormat = {
    logoPosition: LogoPosition;
    logoSize: number;
    fbrAlign: FbrBlockAlign;
    printOptions: PrintFormatOptions;
    notesLabel: string;
    footer: InvoiceFooter;
    logo: string | null;
  };

  // The last saved settings. Save stays disabled until the page differs from them, and Reset
  // puts the page back to them.
  const [saved, setSaved] = useState<SavedPrintFormat>(() => ({
    logoPosition: initialLogoPosition,
    logoSize: initialLogoSize,
    fbrAlign: initialFbrAlign,
    printOptions: initialPrintOptions,
    notesLabel: initialNotesLabel,
    footer: initialFooter,
    logo: logoUrl,
  }));

  function currentValues(): SavedPrintFormat {
    return { logoPosition, logoSize, fbrAlign, printOptions, notesLabel, footer, logo: previewLogo };
  }

  const hasChanges = JSON.stringify(currentValues()) !== JSON.stringify(saved);
  useReportPrintDirty(STANDARD_INVOICE_TEMPLATE_ID, hasChanges);

  function revertToSaved() {
    setLogoPosition(saved.logoPosition);
    setLogoSize(saved.logoSize);
    setFbrAlign(saved.fbrAlign);
    setPrintOptions(saved.printOptions);
    setNotesLabel(saved.notesLabel);
    setFooter(saved.footer);
    setPreviewLogo(saved.logo);
    if (fileRef.current) fileRef.current.value = "";
    clearTemplateError();
  }

  function updateFooter(key: keyof InvoiceFooter, value: string) {
    setFooter((current) => ({ ...current, [key]: value }));
  }

  function readLogoFile(file: File | undefined) {
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/jpg", "image/webp"].includes(file.type.toLowerCase())) {
      toast.error("Upload a PNG, JPG, or WebP logo.");
      return;
    }
    if (file.size > 512_000) {
      toast.error("Logo must be 500 KB or smaller.");
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      setPreviewLogo(typeof reader.result === "string" ? reader.result : null);
    };
    reader.readAsDataURL(file);
  }

  function toggleOption(key: PrintFormatToggleKey, checked: boolean) {
    setPrintOptions((current) => ({ ...current, [key]: checked }));
  }

  const customBlocks = printOptions.customBlocks ?? [];

  function setCustomBlocks(update: (blocks: CustomPrintBlock[]) => CustomPrintBlock[]) {
    setPrintOptions((current) => ({ ...current, customBlocks: update(current.customBlocks ?? []) }));
  }

  const headerOffsets = printOptions.headerOffsets ?? DEFAULT_HEADER_OFFSETS;

  function changeHeaderOffset(key: keyof HeaderOffsets, offset: HeaderOffset) {
    setPrintOptions((current) => ({
      ...current,
      headerOffsets: { ...(current.headerOffsets ?? DEFAULT_HEADER_OFFSETS), [key]: offset },
    }));
  }

  function changeCompanyScale(scale: number) {
    setPrintOptions((current) => ({ ...current, companyScale: scale }));
  }

  function changeNotesScale(scale: number) {
    setPrintOptions((current) => ({ ...current, notesScale: scale }));
  }

  function changeFooterScale(scale: number) {
    setPrintOptions((current) => ({ ...current, footerScale: scale }));
  }

  const blockStyles = printOptions.blockStyles ?? DEFAULT_BLOCK_STYLES;

  function addCustomBlock(kind: CustomBlockKind) {
    setCustomBlocks((blocks) => (blocks.length >= MAX_CUSTOM_BLOCKS ? blocks : [...blocks, createCustomBlock(kind)]));
  }

  function changeCustomBlock(id: string, patch: Partial<Pick<CustomPrintBlock, "title" | "body">>) {
    setCustomBlocks((blocks) => blocks.map((block) => (block.id === id ? { ...block, ...patch } : block)));
  }

  function removeCustomBlock(id: string) {
    setCustomBlocks((blocks) => blocks.filter((block) => block.id !== id));
  }

  function moveCustomBlock(id: string, direction: -1 | 1) {
    setCustomBlocks((blocks) => {
      const index = blocks.findIndex((block) => block.id === id);
      const target = index + direction;
      if (index < 0 || target < 0 || target >= blocks.length) return blocks;
      const next = [...blocks];
      [next[index], next[target]] = [next[target]!, next[index]!];
      return next;
    });
  }

  function buildSettingsFormData() {
    const formData = new FormData();
    formData.set("logoData", previewLogo || "");
    formData.set("logoPosition", logoPosition);
    formData.set("logoSize", String(logoSize));
    formData.set("fbrAlign", fbrAlign);
    formData.set("notesLabel", notesLabel);
    formData.set("footerAddress", footer.address);
    formData.set("footerEmail", footer.email);
    formData.set("footerPhone", footer.phone);
    formData.set("footerLandline", footer.landline);
    formData.set("footerNotes", footer.notes);
    for (const toggle of [...FIELD_TOGGLES, ...LINE_ITEM_TOGGLES]) {
      if (printOptions[toggle.key]) formData.set(toggle.key, "on");
    }
    if (printOptions.showHsCode ?? true) formData.set("showHsCode", "on");
    if (printOptions.showTaxRate ?? true) formData.set("showTaxRate", "on");
    formData.set("customBlocks", JSON.stringify(customBlocks));
    formData.set("headerOffsets", JSON.stringify(headerOffsets));
    formData.set("blockStyles", JSON.stringify(blockStyles));
    formData.set("companyScale", String(printOptions.companyScale ?? 100));
    formData.set("notesScale", String(printOptions.notesScale ?? 100));
    formData.set("footerScale", String(printOptions.footerScale ?? 100));
    return formData;
  }

  function buildTemplateBody() {
    return buildPrintFormatTemplateBody({
      logoPosition,
      logoSize,
      fbrAlign,
      printOptions,
      notesLabel,
      logoData: previewLogo,
    });
  }

  function applyTemplateBody(body: {
    logoPosition: LogoPosition;
    logoSize: number;
    fbrAlign: FbrBlockAlign;
    printOptions: PrintFormatOptions;
    notesLabel: string;
    logoData: string | null;
  }) {
    setLogoPosition(body.logoPosition);
    setLogoSize(body.logoSize);
    setFbrAlign(body.fbrAlign);
    setPrintOptions(body.printOptions);
    setNotesLabel(body.notesLabel);
    setPreviewLogo(body.logoData);
    if (fileRef.current) fileRef.current.value = "";
  }

  function showTemplateError(message: string) {
    setTemplateError(message);
    toast.error(message);
  }

  function clearTemplateError() {
    setTemplateError(null);
  }

  function handleSave() {
    startTransition(async () => {
      clearTemplateError();
      const result = await savePrintFormatSettings(buildSettingsFormData());
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setSaved(currentValues());
      toast.success("Print format settings saved.");
    });
  }

  function handleSaveTemplate() {
    const name = templateName.trim();
    if (!name) {
      showTemplateError("Enter a template name.");
      return;
    }

    startTransition(async () => {
      clearTemplateError();
      const formData = new FormData();
      formData.set("templateName", name);
      formData.set("templateBody", buildTemplateBody());
      const result = await savePrintFormatTemplate(formData);
      if (!result.ok) {
        showTemplateError(result.error);
        return;
      }

      setTemplates((current) => {
        const next = current.filter((template) => template.id !== result.id);
        next.push({ id: result.id, name: result.name, valid: true });
        return next.sort((a, b) => a.name.localeCompare(b.name));
      });
      setTemplateName(result.name);
      setLoadedId(result.id);
      setNaming(false);
      toast.success(`Template "${result.name}" saved.`);
    });
  }

  function handleApplyTemplate(id: string, name: string, valid: boolean) {
    if (!valid) {
      showTemplateError(`Template "${name}" is invalid. Delete it and save a new one.`);
      return;
    }

    if (hasChanges && !window.confirm(t("print.editor.leave"))) return;
    startTransition(async () => {
      clearTemplateError();
      const result = await getPrintFormatTemplate(id);
      if (!result.ok) {
        showTemplateError(result.error);
        return;
      }
      applyTemplateBody(result.body);
      setTemplateName(result.name);
      toast.success(`Template "${name}" loaded.`);
    });
  }

  function handleDeleteTemplate(id: string, name: string) {
    startTransition(async () => {
      clearTemplateError();
      await deletePrintFormatTemplate(id);
      setTemplates((current) => current.filter((template) => template.id !== id));
      toast.success(`Template "${name}" deleted.`);
    });
  }

  function handleSetDefaultTemplate(templateId: string) {
    startTransition(async () => {
      clearTemplateError();
      const result = await saveDefaultPrintTemplate(templateId || null);
      if (!result.ok) {
        showTemplateError(result.error);
        return;
      }
      setDefaultTemplateId(templateId);
      toast.success(templateId ? "Default template updated." : "Default template cleared.");
    });
  }

  function handleRemoveLogo() {
    startTransition(async () => {
      await removeInvoiceLogo();
      setPreviewLogo(null);
      setLogoPosition("left");
      // The logo is removed on the server right away, so it is part of the saved state too.
      setSaved((current) => ({ ...current, logo: null, logoPosition: "left" }));
      if (fileRef.current) fileRef.current.value = "";
      toast.success("Logo removed.");
    });
  }

  const companyWithLogo = preview.company ? { ...preview.company, logoUrl: previewLogo } : preview.company;

  // Logo, company name and notes line can be dragged and resized right on the invoice.
  const printView = (
    <DocumentPrintView
        {...preview}
        company={companyWithLogo}
        logoPosition={logoPosition}
        logoSize={logoSize}
        fbrAlign={fbrAlign}
        notesLabel={notesLabel}
        printOptions={printOptions}
        footer={footer}
        onHeaderOffsetChange={changeHeaderOffset}
        onLogoSizeChange={setLogoSize}
        onCompanyScaleChange={changeCompanyScale}
        onNotesScaleChange={changeNotesScale}
        onFooterScaleChange={changeFooterScale}
        notesEditor={{
          value: footer.notes,
          onChange: (value) => updateFooter("notes", value),
          suggestions: NOTES_SUGGESTIONS,
        }}
    />
  );


  const columnToggles = [
    { key: "showHsCode" as const, label: "HS code", description: "Tariff code on each line", checked: printOptions.showHsCode !== false },
    { key: "showTaxRate" as const, label: "Tax %", description: "Rate on each line", checked: printOptions.showTaxRate !== false },
    { key: "showLineSalesTax" as const, label: "Sales tax", description: "Per-line amount", checked: printOptions.showLineSalesTax },
    { key: "showLineFurtherTax" as const, label: "Further tax", description: "Per-line amount", checked: printOptions.showLineFurtherTax },
  ];
  const fieldToggles = FIELD_TOGGLES.map((toggle) => ({
    key: toggle.key,
    label: toggle.label,
    description: toggle.description,
    checked: printOptions[toggle.key] !== false,
  }));
  const shownCount = (list: { checked: boolean }[]) => list.filter((item) => item.checked).length;

  const logoMenu = (
    <div className="flex flex-col gap-3.5">
      <label className="flex min-h-[72px] cursor-pointer items-center gap-3 rounded-2xl border-2 border-dashed bg-muted/30 p-3 hover:bg-muted/50">
        <span className="flex h-12 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-white">
          {previewLogo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={previewLogo} alt="Company logo" className="max-h-full max-w-full object-contain" />
          ) : (
            <Upload className="h-4 w-4 text-muted-foreground" aria-hidden />
          )}
        </span>
        <span className="min-w-0 flex-1 text-xs leading-snug text-muted-foreground [&>span]:truncate">
          <span className="block text-sm font-medium text-foreground">{previewLogo ? "Replace logo" : "Upload logo"}</span>
          PNG, JPG, WebP · 500 KB
        </span>
        <input
          ref={fileRef}
          id="invoice-logo"
          type="file"
          accept="image/png,image/jpeg,image/webp"
          aria-label="Logo file"
          className="sr-only"
          onChange={(event) => readLogoFile(event.target.files?.[0])}
        />
        {previewLogo ? (
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label="Remove logo"
            title="Remove logo"
            className="shrink-0 text-destructive hover:text-destructive"
            onClick={(event) => {
              event.preventDefault();
              handleRemoveLogo();
            }}
            disabled={pending}
          >
            <Trash2 className="h-4 w-4" aria-hidden />
          </Button>
        ) : null}
      </label>
      <div className="flex flex-col gap-1.5">
        <span className="text-xs font-semibold text-muted-foreground">Logo side</span>
        <SegmentedControl
          label="Logo side"
          value={logoPosition}
          options={[{ value: "left", label: "Left" }, { value: "right", label: "Right" }]}
          onChange={setLogoPosition}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
          <label htmlFor="logo-size">Logo size</label>
          <span className="font-medium tabular-nums">{logoSize} px</span>
        </span>
        <input
          id="logo-size"
          type="range"
          min={MIN_LOGO_SIZE}
          max={MAX_LOGO_SIZE}
          step={4}
          value={logoSize}
          onChange={(event) => setLogoSize(Number(event.target.value))}
          className="w-full accent-[var(--color-forest,#274b3f)]"
        />
      </div>
    </div>
  );

  const fbrMenu = (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs font-semibold text-muted-foreground">Position of the FBR logo and QR code</span>
      <SegmentedControl
        label="FBR block position"
        value={fbrAlign}
        options={FBR_ALIGNS.map((align) => ({ value: align, label: FBR_ALIGN_LABELS[align] }))}
        onChange={setFbrAlign}
      />
    </div>
  );

  const footerMenu = (
    <FieldGroup className="gap-3">
      <Field className="gap-1.5">
        <FieldLabel htmlFor="footer-address" className="text-xs">Address</FieldLabel>
        <Textarea
          id="footer-address"
          value={footer.address}
          onChange={(event) => updateFooter("address", event.target.value)}
          rows={2}
          maxLength={FOOTER_MAX_LENGTH}
        />
      </Field>
      <Field className="gap-1.5">
        <FieldLabel htmlFor="footer-email" className="text-xs">Email</FieldLabel>
        <Input
          id="footer-email"
          type="email"
          value={footer.email}
          onChange={(event) => updateFooter("email", event.target.value)}
          maxLength={FOOTER_MAX_LENGTH}
        />
      </Field>
      <Field className="gap-1.5">
        <FieldLabel htmlFor="footer-phone" className="text-xs">Mobile</FieldLabel>
        <Input
          id="footer-phone"
          type="tel"
          value={footer.phone}
          onChange={(event) => updateFooter("phone", formatPhoneInputAsYouType(event.target.value))}
          maxLength={FOOTER_MAX_LENGTH}
        />
      </Field>
      <Field className="gap-1.5">
        <FieldLabel htmlFor="footer-landline" className="text-xs">Landline</FieldLabel>
        <Input
          id="footer-landline"
          type="tel"
          value={footer.landline}
          onChange={(event) => updateFooter("landline", event.target.value)}
          maxLength={FOOTER_MAX_LENGTH}
        />
      </Field>
    </FieldGroup>
  );

  const validTemplates = templates.filter((template) => template.valid);
  const loadedTemplate = templates.find((template) => template.id === loadedId);
  const templatesMenu = (
    <div className="flex flex-col gap-2">
      {templateError ? (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2">
          <FieldError>{templateError}</FieldError>
        </div>
      ) : null}
      <div className="flex gap-2">
        <div className="min-w-0 flex-1">
          <ErpDropdown
            aria-label="Saved format"
            value={loadedId}
            minMenuWidth={220}
            disabled={pending}
            options={[
              { value: "", label: "Standard" + (!defaultTemplateId ? " · default" : "") },
              ...validTemplates.map((template) => ({
                value: template.id,
                label: template.name + (template.id === defaultTemplateId ? " · default" : ""),
              })),
            ]}
            onChange={(id) => {
              if (!id) {
                if (hasChanges && !window.confirm(t("print.editor.leave"))) return;
                revertToSaved();
                setLoadedId("");
                return;
              }
              const template = templates.find((item) => item.id === id);
              if (template) {
                setLoadedId(id);
                handleApplyTemplate(id, template.name, template.valid);
              }
            }}
          />
        </div>
        <Button type="button" variant="outline" onClick={() => setNaming((value) => !value)} disabled={pending}>
          <Plus className="h-3.5 w-3.5" aria-hidden /> New
        </Button>
      </div>
      {naming ? (
        <Field data-invalid={templateError ? true : undefined}>
          <FieldLabel htmlFor="template-name" className="text-xs">Format name</FieldLabel>
          <div className="flex gap-2">
            <Input
              id="template-name"
              value={templateName}
              aria-invalid={templateError ? true : undefined}
              onChange={(event) => {
                setTemplateName(event.target.value);
                if (templateError) clearTemplateError();
              }}
              placeholder="Standard sale invoice"
              className={cn("min-w-0", templateError && "border-destructive")}
            />
            <Button type="button" onClick={handleSaveTemplate} disabled={pending}>
              Save
            </Button>
          </div>
        </Field>
      ) : null}
      {loadedTemplate ? (
        <div className="flex gap-2 text-xs">
          {loadedTemplate.id !== defaultTemplateId ? (
            <Button type="button" variant="ghost" size="sm" onClick={() => handleSetDefaultTemplate(loadedTemplate.id)} disabled={pending}>
              Set as default
            </Button>
          ) : null}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-destructive hover:text-destructive"
            onClick={() => {
              handleDeleteTemplate(loadedTemplate.id, loadedTemplate.name);
              setLoadedId("");
            }}
            disabled={pending}
          >
            Delete
          </Button>
        </div>
      ) : null}
    </div>
  );

  const logoSummary = previewLogo ? `${logoPosition === "left" ? "Left" : "Right"} · ${logoSize} px` : "No logo";
  const footerParts = [
    footer.address && "Address",
    footer.email && "email",
    footer.phone && "mobile",
    footer.landline && "landline",
  ].filter(Boolean) as string[];

  const savedFormatBar = (
    <div className="flex flex-col gap-2">
      <span className="text-xs font-semibold text-muted-foreground">{t("print.editor.savedFormat")}</span>
      {templatesMenu}
    </div>
  );

  const sections: EditorSection[] = [
    { id: "logo", label: "Logo & header", summary: logoSummary, content: logoMenu },
    {
      id: "fields",
      label: "Header fields",
      summary: `${shownCount(fieldToggles)} of ${fieldToggles.length} shown`,
      content: <div className="flex flex-col">{fieldToggles.map((toggle) => <SwitchRow key={toggle.key} label={toggle.label} description={toggle.description} checked={toggle.checked} onChange={(next) => toggleOption(toggle.key, next)} />)}</div>,
    },
    {
      id: "columns",
      label: "Table columns",
      summary: `${shownCount(columnToggles)} of ${columnToggles.length} shown`,
      content: <div className="flex flex-col">{columnToggles.map((toggle) => <SwitchRow key={toggle.key} label={toggle.label} description={toggle.description} checked={toggle.checked} onChange={(next) => toggleOption(toggle.key, next)} />)}</div>,
    },
    { id: "fbr", label: "FBR block", summary: `Aligned ${fbrAlign}`, content: fbrMenu },
    { id: "footer", label: "Footer", summary: footerParts.length ? footerParts.join(", ") : "Empty", content: footerMenu, previewFocus: "bottom" },
    { id: "blocks", label: "Extra blocks", summary: `${customBlocks.length} of ${MAX_CUSTOM_BLOCKS} added`, content: (
      <AddedBlocksEditor blocks={customBlocks} onAdd={addCustomBlock} onChange={changeCustomBlock} onRemove={removeCustomBlock} onMove={moveCustomBlock} />
    ) },
  ];

  return (
    <PrintEditorShell
      sections={sections}
      topSlot={savedFormatBar}
      dirty={hasChanges}
      saving={pending}
      onSave={handleSave}
      onDiscard={revertToSaved}
      showFbrHint
      showJump
      renderPreview={(zoom) => (
        <PrintPreviewShell embedded zoom={zoom}>
          {printView}
        </PrintPreviewShell>
      )}
    />
  );
}
