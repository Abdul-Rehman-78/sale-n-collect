"use client";

import { AppLink as Link } from "@/components/loading/app-link";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useLoadingRouter as useRouter } from "@/components/loading/loading-provider";
import { ArrowRight, CheckCircle2, FileWarning, RotateCcw } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import { confirmImportDraft, resetPurchaseImportReview, retryPurchaseImport, savePurchaseImportReview } from "@/actions/purchase-imports";
import type { PartyRecord } from "@/actions/parties";
import type { CatalogItemRecord } from "@/lib/catalog-item-utils";
import { documentHref } from "@/lib/document-routes";
import { DEFAULT_LINE_UOM } from "@/lib/documents";
import { DOCUMENT_META } from "@/lib/nav";
import { applyCatalogItemUrdu } from "@/lib/document-line-urdu";
import { matchCatalogItem, reviewIssues } from "@/lib/purchase-import/review-model";
import type { Item, PurchaseImportReviewedData, PurchaseImportReviewLine } from "@/types/database";
import { Button } from "@/components/ui/button";
import { useInvoiceNavigationGuard } from "@/components/sale-invoice/use-invoice-navigation-guard";
import { ImportWorkflow } from "@/components/purchase-import/workflow";
import { AppHeaderSlot } from "@/components/app-header-slot";
import { ImportSourceViewer } from "@/components/purchase-import/source-viewer";
import { ImportDocumentDetails } from "@/components/purchase-import/document-details";
import { ImportLineEditor } from "@/components/purchase-import/line-editor";
import { ImportReviewIssues, ImportTotals } from "@/components/purchase-import/totals-issues";
import { ImportReviewActions } from "@/components/purchase-import/review-actions";
import { ImportConfirmationDialog } from "@/components/purchase-import/confirmation-dialog";
import type { PurchaseImportReviewContext } from "@/components/purchase-import/types";
import { usePurchaseImportStatusPoll } from "@/components/purchase-import/use-import-status-poll";
export type { PurchaseImportReviewContext } from "@/components/purchase-import/types";

function fingerprint(data: PurchaseImportReviewedData) {
  return JSON.stringify({ ...data, updatedAt: "" });
}
const emptyReview: PurchaseImportReviewedData = { partyId: null, locationId: null, date: "", lines: [], notes: "", discount: 0, poNo: "", deliveryChallanNo: "", linkToDocumentId: null, updatedAt: "" };

export function PurchaseImportReview({ context }: { context: PurchaseImportReviewContext }) {
  const router = useRouter();
  const { import: row, permissions } = context;
  const source = row.extractedData;
  const linked = Boolean(row.documentId) || row.extractionStatus === "linked";
  const readOnly = permissions.readOnly || linked;
  const showForm = row.extractionStatus === "needs_review" || linked;
  const [data, setData] = useState<PurchaseImportReviewedData>(context.reviewed || emptyReview);
  const [lineKeys, setLineKeys] = useState(() => (context.reviewed?.lines || []).map((_, index) => `initial-${index}`));
  const [vendors, setVendors] = useState(context.vendors);
  const [items, setItems] = useState(context.items);
  const [savedFingerprint, setSavedFingerprint] = useState(() => fingerprint(context.reviewed || emptyReview));
  const [savedAt, setSavedAt] = useState(row.reviewedData?.updatedAt || "");
  const [resetSnapshot, setResetSnapshot] = useState("");
  const [operation, setOperation] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [confirmation, setConfirmation] = useState<{ kind: "leave" | "reset"; proceed: () => void } | null>(null);
  const [pending, startTransition] = useTransition();
  const busy = useRef(false);
  const workspace = useRef<HTMLDivElement>(null);
  const dirty = !readOnly && fingerprint(data) !== savedFingerprint;
  const bypassNavigationGuard = useInvoiceNavigationGuard(dirty, "You have unsaved import changes. Discard them and leave?", (proceed) => setConfirmation({ kind: "leave", proceed }));
  const duplicateUnresolved = Boolean(context.duplicate && !linked && !data.linkToDocumentId && data.duplicateChoice !== "create_new");
  const issues = useMemo(() => [...reviewIssues(data, source, row.documentType), ...(duplicateUnresolved ? [{ id: "duplicate", target: "import-duplicate", message: "Choose how to resolve the existing draft", blocking: true }] : [])], [data, source, row.documentType, duplicateUnresolved]);
  const blockers = issues.filter((issue) => issue.blocking).length;
  const stale = context.extractionStale && resetSnapshot !== row.updatedAt;

  useEffect(() => {
    const root = workspace.current;
    const viewport = root?.closest("#main-content");
    if (!root || !(viewport instanceof HTMLElement)) return;
    const actions = root.querySelector(".purchase-import-actions");
    const shell = root.closest(".erp-app-shell") as HTMLElement | null;
    const measure = () => {
      const headerInset = parseFloat(getComputedStyle(viewport).getPropertyValue("--erp-header-h")) || 0;
      root.style.setProperty("--import-viewport-height", `${Math.max(0, viewport.clientHeight - headerInset)}px`);
      root.style.setProperty("--import-actions-height", `${actions?.getBoundingClientRect().height || 0}px`);
      if (actions && shell) {
        const bottomBarHeight = shell.getBoundingClientRect().bottom - viewport.getBoundingClientRect().bottom;
        shell.style.setProperty("--import-actions-fab-bottom", `${bottomBarHeight + actions.getBoundingClientRect().height + 32}px`);
      }
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(viewport);
    if (actions) observer.observe(actions);
    return () => { observer.disconnect(); shell?.style.removeProperty("--import-actions-fab-bottom"); };
  }, [readOnly, showForm]);

  usePurchaseImportStatusPoll([row]);

  function update(patch: Partial<PurchaseImportReviewedData>) {
    if (readOnly || busy.current) return;
    setData((previous) => ({ ...previous, ...patch })); setError("");
  }
  function updateLine(index: number, patch: Partial<PurchaseImportReviewLine>) {
    if (readOnly || busy.current) return;
    setData((previous) => ({ ...previous, lines: previous.lines.map((line, i) => i === index ? { ...line, ...patch } : line) })); setError("");
  }
  function selectItem(index: number, itemId: string) {
    const item = items.find((candidate) => candidate.id === itemId);
    if (!item) return;
    const matched = matchCatalogItem(data.lines[index], item);
    const urdu = applyCatalogItemUrdu(
      {
        itemId: matched.itemId,
        description: matched.description,
        descriptionUr: (matched as { descriptionUr?: string }).descriptionUr,
      },
      { id: item.id, name: item.name, nameUr: (item as Item & { nameUr?: string }).nameUr },
    );
    updateLine(index, { ...matched, ...urdu });
  }
  function itemCreated(index: number, item: CatalogItemRecord) {
    const catalogItem: Item = { ...item, tenantId: row.tenantId, uomId: "", reorderLevel: 0, locationId: null };
    setItems((previous) => [...previous.filter((candidate) => candidate.id !== item.id), catalogItem]);
    const matched = matchCatalogItem(data.lines[index], catalogItem);
    const urdu = applyCatalogItemUrdu(
      {
        itemId: matched.itemId,
        description: matched.description,
        descriptionUr: (matched as { descriptionUr?: string }).descriptionUr,
      },
      { id: catalogItem.id, name: catalogItem.name, nameUr: catalogItem.nameUr },
    );
    updateLine(index, { ...matched, ...urdu });
  }
  function vendorCreated(party: PartyRecord) {
    setVendors((previous) => [
      ...previous.filter((candidate) => candidate.id !== party.id),
      { ...party, tenantId: row.tenantId, regionId: null, email: "" },
    ]);
  }
  function addLine() {
    if (readOnly || busy.current) return;
    setData((previous) => ({ ...previous, lines: [...previous.lines, { itemId: "", itemCode: "", description: "", hsCode: "", uomCode: DEFAULT_LINE_UOM, qty: 1, rate: 0, taxRate: 18 }] }));
    setLineKeys((previous) => [...previous, crypto.randomUUID()]);
  }
  function removeLine(index: number) {
    if (readOnly || busy.current) return;
    setData((previous) => ({ ...previous, lines: previous.lines.filter((_, i) => i !== index) }));
    setLineKeys((previous) => previous.filter((_, i) => i !== index));
  }

  function run(name: string, action: () => Promise<void>) {
    if (busy.current) return;
    busy.current = true; setOperation(name); setError("");
    startTransition(async () => {
      try { await action(); }
      catch (err) { setError(err instanceof Error ? err.message : "Could not complete this action. Try again."); }
      finally { busy.current = false; setOperation(null); }
    });
  }
  async function persist() {
    const result = await savePurchaseImportReview(row.id, data);
    setSavedAt(result.savedAt); setSavedFingerprint(fingerprint(data));
  }
  function save() { if (permissions.canSave) run("save", async () => { await persist(); router.refresh({ feedback: "silent" }); }); }
  function confirm() {
    if (!permissions.canConfirm || blockers) return;
    run("confirm", async () => { await persist(); const result = await confirmImportDraft(row.id); bypassNavigationGuard(); router.push(result.href); });
  }
  function reset() {
    if (!permissions.canSave) return;
    const proceed = () => run("reset", async () => {
      const result = await resetPurchaseImportReview(row.id);
      setData(result.reviewed); setLineKeys(result.reviewed.lines.map((_, index) => `reset-${index}`));
      setSavedAt(result.reviewed.updatedAt); setSavedFingerprint(fingerprint(result.reviewed)); setResetSnapshot(row.updatedAt); router.refresh({ feedback: "silent" });
    });
    if (dirty) setConfirmation({ kind: "reset", proceed });
    else proceed();
  }
  function retry() {
    if (!permissions.canRetry) return;
    run("retry", async () => { const result = await retryPurchaseImport(row.id); if (!result.ok) setError("Extraction is still unavailable. Your PDF is saved. Try again shortly."); router.refresh({ feedback: "silent" }); });
  }

  return <div ref={workspace} className="purchase-import-review @container/import-review space-y-5">
    <header className="purchase-import-header flex flex-col gap-4">
      <div className="min-w-0"><p className="break-all text-sm text-muted-foreground">{row.fileName}<span className="mx-2 text-muted-foreground/40">·</span>{DOCUMENT_META[row.documentType]?.title}{showForm && !linked ? <span className="ml-2 inline-flex rounded-md bg-[var(--color-field)] px-1.5 py-0.5 text-xs">{dirty ? "Unsaved changes" : savedAt ? "Progress saved" : "Not saved yet"}</span> : null}</p></div>
      {/* Desktop progress pill lives in the app header; mobile keeps it inline. */}
      <AppHeaderSlot><ImportWorkflow step={linked ? 3 : 2} className="w-auto" /></AppHeaderSlot>
      <ImportWorkflow step={linked ? 3 : 2} className="md:hidden" />
    </header>
    {linked && row.documentId && row.documentNumber ? <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[var(--color-success-tint)] px-4 py-3"><p className="flex items-center gap-2 text-sm text-[var(--color-success-ink)]"><CheckCircle2 className="size-4" />Draft {row.documentNumber} created</p><Link href={documentHref(row.documentType, { id: row.documentId, number: row.documentNumber })} className="inline-flex min-h-10 items-center gap-2 text-sm font-medium">Open draft <ArrowRight className="size-4" /></Link></div> : null}
    {stale && !linked && showForm ? <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[var(--color-warning-tint)] px-4 py-3 text-[var(--color-warning-ink)]"><div><p className="text-sm font-medium">A new extraction is available</p><p className="mt-1 text-xs">Your saved edits are preserved. You can reset them to use the new extraction.</p></div>{permissions.canSave ? <Button type="button" variant="outline" disabled={pending} onClick={reset}><RotateCcw className="size-4" />Reset to extraction</Button> : null}</div> : null}
    {context.duplicate && !linked && showForm ? <section id="import-duplicate" className="scroll-mt-4 rounded-2xl border border-[var(--color-warning-ink)]/20 bg-[var(--color-warning-tint)] p-4"><p className="text-sm font-medium text-[var(--color-warning-ink)]">A draft already exists for this file</p><p className="mt-1 text-xs text-[var(--color-warning-ink)]">Choose whether to link to {context.duplicate.documentNumber} or create a separate draft.</p>{!readOnly ? <div className="mt-3 flex flex-wrap gap-2"><Button type="button" variant={data.linkToDocumentId ? "default" : "outline"} disabled={pending} onClick={() => update({ linkToDocumentId: context.duplicate!.documentId, duplicateChoice: "link" })}>Link to {context.duplicate.documentNumber}</Button><Button type="button" variant={data.duplicateChoice === "create_new" ? "default" : "outline"} disabled={pending} onClick={() => update({ linkToDocumentId: null, duplicateChoice: "create_new" })}>Create a separate draft</Button></div> : null}</section> : null}
    {showForm && !linked ? <ImportReviewIssues issues={issues} pagesSkipped={source?.pagesSkipped || 0} readOnly={readOnly} /> : null}
    {readOnly && !linked && showForm ? <p className="text-sm text-muted-foreground">You can view this import. Ask your company admin for permission to save reviews and create drafts.</p> : null}
    <div className="purchase-import-workspace grid min-w-0 grid-cols-1 items-start gap-5">
      <ImportSourceViewer id={row.id} fileName={row.fileName} mimeType={row.mimeType} />
      {showForm ? <div className="min-w-0 space-y-5">
        <ImportDocumentDetails context={context} data={data} vendors={vendors} disabled={readOnly || pending} onChange={update} onVendorCreated={vendorCreated} />
        <ImportLineEditor lines={data.lines} lineKeys={lineKeys} items={items} source={source} documentType={row.documentType} disabled={readOnly || pending} onChange={updateLine} onSelectItem={selectItem} onItemCreated={itemCreated} onAdd={addLine} onRemove={removeLine} />
        <ImportTotals data={data} source={source} documentType={row.documentType} disabled={readOnly || pending} onDiscountChange={(discount) => update({ discount })} />
      </div> : <section className="flex flex-col items-center rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card px-6 py-12 text-center">
        {["pending", "processing"].includes(row.extractionStatus) ? <><Spinner className="mb-4 size-8 text-[var(--color-violet-deep)]" /><h2 className="text-lg font-medium">Reading your PDF</h2><p className="mt-2 max-w-sm text-sm text-muted-foreground">This page updates when extraction finishes. Your PDF is saved.</p><Button type="button" variant="outline" className="mt-5" onClick={() => router.refresh({ feedback: "silent" })}>Check status</Button></> : <><FileWarning className="mb-4 size-8 text-[var(--color-warning-ink)]" strokeWidth={1.5} /><h2 className="text-lg font-medium">We couldn’t extract this PDF</h2><p className="mt-2 max-w-sm text-sm text-muted-foreground">Your PDF is saved. Retry extraction, or return to imports and choose another file.</p>{permissions.canRetry ? <Button type="button" className="mt-5" onClick={retry} disabled={pending}>{pending ? <Spinner className="size-4" /> : <RotateCcw className="size-4" />}Retry extraction</Button> : null}{row.extractionError ? <details className="mt-4 max-w-full text-left text-xs text-muted-foreground"><summary className="cursor-pointer">Error details</summary><p className="mt-2 break-words">{row.extractionError}</p></details> : null}</>}
      </section>}
    </div>
    {error ? <div role="alert" className="rounded-xl bg-[var(--color-danger-bg)] px-4 py-3 text-sm text-destructive">{error}</div> : null}
    {!readOnly && showForm ? <ImportReviewActions dirty={dirty} savedAt={savedAt} busy={pending} operation={operation} canSave={permissions.canSave} canConfirm={permissions.canConfirm} blockers={blockers} linkExisting={Boolean(data.linkToDocumentId)} onSave={save} onConfirm={confirm} /> : null}
    <ImportConfirmationDialog kind={confirmation?.kind || null} onCancel={() => setConfirmation(null)} onConfirm={() => { const proceed = confirmation?.proceed; setConfirmation(null); proceed?.(); }} />
  </div>;
}
