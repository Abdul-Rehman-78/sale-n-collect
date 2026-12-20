"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Building2, Library, MessageCircle, RotateCcw, Search, SlidersHorizontal, Send, ChevronDown, Loader2 } from "lucide-react";
import { useI18n } from "@/components/language-provider";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { StudioAssignments, StudioLibrary, StudioPreview, type StudioChannelFilter } from "./studio-panels";
import { templateDraftFields, type TemplateDraftDefinition } from "@/lib/superadmin/template-draft";
import { toast } from "sonner";
import {
  bulkSetTemplateCompanyGrants,
  linkSuperadminWhatsAppTemplate,
  resetSuperadminTenantTemplateOverride,
  saveMasterTemplateDetails,
  saveSuperadminTenantTemplateOverride,
  sendTemplateTest,
  setSuperadminCompanyTemplateGrant,
  type SuperadminTemplateOrgSummary,
  type SuperadminTenantTemplateDetail,
  type TemplateCompanyAssignmentRow,
  type TemplateTestResult,
} from "@/actions/superadmin-template-test";
import { SuperadminHeaderActions } from "@/components/superadmin/superadmin-header-actions";
import { MetaTemplateStatusBadge } from "./meta-template-status-badge";
import { CompanyCentralTemplateGovernanceCard } from "@/components/superadmin/company-central-template-governance-card";
import { PLATFORM_TOOLBAR_CONTROL } from "@/components/platform/platform-list-toolbar";
import { Button } from "@/components/ui/button";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import {
  DEFAULT_DOCUMENT_TEMPLATE_SAMPLE,
  DEFAULT_TEMPLATE_SAMPLE,
  TEMPLATE_CATALOG,
  catalogTemplateLanguage,
  channelOfTemplate,
  templateUsesDocumentSample,
  type MetaTemplateApproval,
  type TemplateId,
  type TemplatePreview,
  type TemplatePreviewSample,
} from "@/lib/superadmin/template-catalog-list";
import type { TenantResolvedTemplate } from "@/lib/templates/service";
import type { PlatformTemplate } from "@/types/database";
import { cn } from "@/lib/utils";
import type { SyncedMetaTemplate, WhatsAppTemplateSnapshot, WhatsAppTemplateAccountLinks, WhatsAppTemplateAccountOption } from "@/lib/whatsapp/template-sync-types";
import { syncedTemplateApproval, syncedTemplatePreview } from "@/lib/whatsapp/template-sync-preview";
import { findApprovedTemplateAccount, preferredSyncedTemplate, syncedTemplateForCatalogId, templateAccountVersions } from "@/lib/whatsapp/template-preferred-account";

type SelectedData = { master: PlatformTemplate | null; detail: SuperadminTenantTemplateDetail | null; preview: TemplatePreview | null; previewFailed: boolean };
const STUDIO_CACHE_MS = 30_000;

async function readStudio<T>(body: Record<string, unknown>, signal?: AbortSignal): Promise<T> {
  const response = await fetch("/api/superadmin/templates/read", {
    method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store", body: JSON.stringify(body), signal,
  });
  if (!response.ok) throw new Error("Could not load template data.");
  return response.json() as Promise<T>;
}

const ROLE_OPTIONS = [
  { value: "admin", label: "Company admin" },
  { value: "staff", label: "Staff" },
];

function GrantToggleSwitch({
  checked,
  disabled,
  onCheckedChange,
  label,
}: {
  checked: boolean;
  disabled?: boolean;
  onCheckedChange: (enabled: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={(e) => {
        e.preventDefault();
        onCheckedChange(!checked);
      }}
      className={cn(
        "relative inline-flex h-7 w-12 shrink-0 rounded-full border border-transparent before:absolute before:-inset-y-2 before:inset-x-0 transition-colors",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
        "disabled:cursor-not-allowed disabled:opacity-50",
        checked ? "bg-[var(--color-forest)] dark:bg-primary" : "bg-muted-foreground/35",
      )}
    >
      <span
        aria-hidden
        className={cn(
          "absolute start-0.5 top-0.5 size-5.5 rounded-full bg-white shadow-sm transition-transform",
          checked ? "translate-x-5 rtl:-translate-x-5" : "translate-x-0",
        )}
      />
    </button>
  );
}

export function TemplatesWorkspace() {
  const { t, dir } = useI18n();
  const [tab, setTab] = useState("content");
  const [printActionsContainer, setPrintActionsContainer] = useState<HTMLDivElement | null>(null);
  const [emailDevice, setEmailDevice] = useState<"desktop" | "mobile">("desktop");
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [pendingSelection, setPendingSelection] = useState<{ id?: TemplateId; tenant?: string; preferApproved?: boolean } | null>(null);
  const [bulkConfirm, setBulkConfirm] = useState(false);
  const [detailRefreshNonce, setDetailRefreshNonce] = useState(0);
  const [resourceRefreshNonce, setResourceRefreshNonce] = useState(0);
  const [resourceError, setResourceError] = useState<string | null>(null);
  const [detailLoading, setDetailLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(true);
  const activeTextField = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const selectedCache = useRef(new Map<string, { at: number; sample: string; data: SelectedData }>());
  const sampleRef = useRef<TemplatePreviewSample | null>(null);
  const skipInitialPreview = useRef(false);
  const [assignmentCounts, setAssignmentCounts] = useState<{ granted: number; total: number } | null>(null);
  const [matrixLoading, setMatrixLoading] = useState(false);
  const [approvalsLoading, setApprovalsLoading] = useState(true);
  const [approvalsUnavailable, setApprovalsUnavailable] = useState(false);

  const [selectedId, setSelectedId] = useState<TemplateId>("inv_fbr_tax_standard");
  const [channelFilter, setChannelFilter] = useState<StudioChannelFilter>("all");
  const [catalogSearch, setCatalogSearch] = useState("");

  // Scope: "" = Platform Master, or a specific company tenantId
  const [organizations, setOrganizations] = useState<SuperadminTemplateOrgSummary[]>([]);
  const [orgsLoading, setOrgsLoading] = useState(true);
  const [selectedTenantId, setSelectedTenantId] = useState<string>("");
  const [waSnapshot, setWaSnapshot] = useState<WhatsAppTemplateSnapshot | null>(null);
  const [platformSnapshot, setPlatformSnapshot] = useState<WhatsAppTemplateSnapshot | null>(null);
  const [companySnapshots, setCompanySnapshots] = useState<Record<string, WhatsAppTemplateSnapshot>>({});
  const [selectedMetaKey, setSelectedMetaKey] = useState<string | null>(null);
  const [syncNonce, setSyncNonce] = useState(0);
  const forceSync = useRef(false);
  const forcePlatformSync = useRef(false);
  const [waAccountOptions, setWaAccountOptions] = useState<WhatsAppTemplateAccountOption[]>([]);
  const [waLinks, setWaLinks] = useState<WhatsAppTemplateAccountLinks>({});
  const [linkTargets, setLinkTargets] = useState<Partial<Record<TemplateId, string>>>({});
  const [linkOptionsLoading, setLinkOptionsLoading] = useState(true);
  const [checkingApproved, setCheckingApproved] = useState(false);
  const selectionGeneration = useRef(0);
  const dirtyRef = useRef(false);

  // Sample & preview state
  const [sample, setSample] = useState<TemplatePreviewSample>({
    ...DEFAULT_TEMPLATE_SAMPLE,
    ...DEFAULT_DOCUMENT_TEMPLATE_SAMPLE,
  });
  sampleRef.current = sample;
  const [preview, setPreview] = useState<TemplatePreview | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewRefreshNonce, setPreviewRefreshNonce] = useState(0);

  // Master template state
  const [masterTpl, setMasterTpl] = useState<PlatformTemplate | null>(null);
  const [editDescription, setEditDescription] = useState("");
  const [editSubject, setEditSubject] = useState("");
  const [editHeadline, setEditHeadline] = useState("");
  const [editBodyText, setEditBodyText] = useState("");
  const [editHeading, setEditHeading] = useState("");
  const [editCompanyEditable, setEditCompanyEditable] = useState(false);

  // Multi-company assignments state (for Platform Master view)
  const [companyAssignments, setCompanyAssignments] = useState<TemplateCompanyAssignmentRow[]>([]);
  const [assignmentsLoading, setAssignmentsLoading] = useState(false);
  const [assignmentSearch, setAssignmentSearch] = useState("");

  // Organization-specific template detail & matrix (when selectedTenantId !== "")
  const [orgMatrix, setOrgMatrix] = useState<TenantResolvedTemplate[]>([]);
  const [orgDetail, setOrgDetail] = useState<SuperadminTenantTemplateDetail | null>(null);
  const [orgEditSubject, setOrgEditSubject] = useState("");
  const [orgEditBodyText, setOrgEditBodyText] = useState("");
  const [orgEditHeading, setOrgEditHeading] = useState("");
  const [orgEditAccent, setOrgEditAccent] = useState("");

  // Test send state
  const [recipientEmail, setRecipientEmail] = useState("");
  const [recipientPhone, setRecipientPhone] = useState("");
  const [result, setResult] = useState<TemplateTestResult | null>(null);
  const [waApprovals, setWaApprovals] = useState<Partial<Record<TemplateId, MetaTemplateApproval>>>({});

  const [sending, startSend] = useTransition();
  const [savingMaster, startSaveMaster] = useTransition();
  const [savingOrg, startSaveOrg] = useTransition();
  const [togglingGrant, startToggleGrant] = useTransition();
  const [linkingAccount, startLinkAccount] = useTransition();

  const selected = TEMPLATE_CATALOG.find((t) => t.id === selectedId) ?? TEMPLATE_CATALOG[0];
  const selectedMeta = waSnapshot?.templates.find(item => `${item.id}:${item.language}` === selectedMetaKey) ?? null;
  const channel = selectedMeta ? "whatsapp" : channelOfTemplate(selectedId);
  const documentSampleFields = templateUsesDocumentSample(selectedId);

  useEffect(() => () => { selectionGeneration.current += 1; }, []);

  // Read-only requests use independent HTTP requests, rather than the Server Action queue.
  useEffect(() => {
    let cancelled = false;
    setOrgsLoading(true);
    readStudio<SuperadminTemplateOrgSummary[]>({ kind: "organizations" })
      .then((items) => { if (!cancelled) setOrganizations(items); })
      .catch(() => { if (!cancelled) setResourceError(t("studio.loadError")); })
      .finally(() => { if (!cancelled) setOrgsLoading(false); });
    return () => { cancelled = true; };
  }, [t, resourceRefreshNonce]);

  useEffect(() => {
    let cancelled = false;
    setLinkOptionsLoading(true);
    readStudio<{ accounts: WhatsAppTemplateAccountOption[]; links: WhatsAppTemplateAccountLinks }>({ kind: "whatsapp-accounts" })
      .then(data => { if (!cancelled) { setWaAccountOptions(data.accounts); setWaLinks(data.links); } })
      .catch(() => { if (!cancelled) setResourceError(t("studio.loadError")); })
      .finally(() => { if (!cancelled) setLinkOptionsLoading(false); });
    return () => { cancelled = true; };
  }, [resourceRefreshNonce, t]);

  useEffect(() => {
    let cancelled = false;
    const force = forceSync.current;
    const forcePlatform = forcePlatformSync.current;
    forceSync.current = false;
    forcePlatformSync.current = false;
    setApprovalsLoading(true);
    setApprovalsUnavailable(false);
    setWaSnapshot(null);
    setPlatformSnapshot(null);
    setWaApprovals({});
    Promise.all([
      readStudio<WhatsAppTemplateSnapshot>({ kind: "whatsapp-sync", tenantId: selectedTenantId, force: force && !forcePlatform }),
      selectedTenantId ? readStudio<WhatsAppTemplateSnapshot>({ kind: "whatsapp-sync", tenantId: "", force: force && forcePlatform }) : Promise.resolve(null),
    ]).then(([snapshot, platform]) => {
      if (cancelled) return;
      setWaSnapshot(snapshot);
      setPlatformSnapshot(platform);
      if (selectedTenantId) setCompanySnapshots(current => ({ ...current, [selectedTenantId]: snapshot }));
      const approvals = { ...snapshot.approvals };
      for (const id of ["wa_signup_otp", "wa_password_reset_otp", "wa_password_changed"] as const) {
        if (platform) {
          if (platform.approvals[id]) approvals[id] = platform.approvals[id];
          else delete approvals[id];
        }
      }
      setWaApprovals(approvals);
      setApprovalsUnavailable(Boolean(snapshot.error));
    }).catch(() => { if (!cancelled) setApprovalsUnavailable(true); })
      .finally(() => { if (!cancelled) setApprovalsLoading(false); });
    return () => { cancelled = true; };
  }, [selectedTenantId, syncNonce, resourceRefreshNonce]);

  useEffect(() => {
    let cancelled = false;
    const key = `${selectedTenantId}:${selectedId}`;
    const currentSample = sampleRef.current!;
    const serializedSample = JSON.stringify(currentSample);
    const cached = selectedCache.current.get(key);
    setMasterTpl(null);
    setOrgDetail(null);
    setPreview(null);
    setDetailLoading(true);
    setPreviewLoading(true);
    setLoadError(null);
    setPreviewError(null);
    const cacheValid = Boolean(cached && Date.now() - cached.at < STUDIO_CACHE_MS && cached.sample === serializedSample);
    const request = cacheValid && cached
      ? Promise.resolve(cached.data)
      : readStudio<SelectedData>({ kind: "selected", templateId: selectedId, tenantId: selectedTenantId, sample: currentSample });
    request.then((data) => {
      if (cancelled) return;
      if (!data.master || (selectedTenantId && !data.detail)) throw new Error("Missing template.");
      if (!cacheValid && !data.previewFailed) selectedCache.current.set(key, { at: Date.now(), sample: serializedSample, data });
      setMasterTpl(data.master);
      setOrgDetail(data.detail);
      setPreview(data.preview);
      if (data.previewFailed) setPreviewError(t("studio.previewError"));
      const def = data.master.definition ?? {};
      setEditDescription(data.master.description ?? "");
      setEditSubject(typeof def.subject === "string" ? def.subject : "");
      setEditHeadline(typeof def.headline === "string" ? def.headline : "");
      setEditBodyText(typeof def.bodyText === "string" ? def.bodyText : "");
      setEditHeading(typeof def.heading === "string" ? def.heading : "");
      setEditCompanyEditable(Boolean(data.master.companyEditable));
      const effective = data.detail?.resolved?.effectiveDefinition ?? {};
      setOrgEditSubject(typeof effective.subject === "string" ? effective.subject : "");
      setOrgEditBodyText(typeof effective.bodyText === "string" ? effective.bodyText : "");
      setOrgEditHeading(typeof effective.heading === "string" ? effective.heading : "");
      setOrgEditAccent(typeof effective.accentColor === "string" ? effective.accentColor : "");
      skipInitialPreview.current = JSON.stringify(sampleRef.current) === serializedSample;
      setDetailLoading(false);
      setPreviewLoading(false);
    }).catch(() => { if (!cancelled) { setLoadError(t("studio.loadError")); setDetailLoading(false); setPreviewLoading(false); } });
    return () => { cancelled = true; };
  }, [selectedId, selectedTenantId, detailRefreshNonce, t]);

  useEffect(() => {
    if (selectedTenantId) { setAssignmentCounts(null); return; }
    let cancelled = false;
    setAssignmentCounts(null);
    readStudio<{ granted: number; total: number }>({ kind: "counts", templateId: selectedId })
      .then((counts) => { if (!cancelled) setAssignmentCounts(counts); })
      .catch(() => { if (!cancelled) setResourceError(t("studio.loadError")); });
    return () => { cancelled = true; };
  }, [selectedId, selectedTenantId, previewRefreshNonce, t]);

  useEffect(() => {
    if (selectedTenantId || tab !== "access") { setCompanyAssignments([]); return; }
    let cancelled = false;
    setAssignmentsLoading(true);
    setCompanyAssignments([]);
    readStudio<TemplateCompanyAssignmentRow[]>({ kind: "assignments", templateId: selectedId })
      .then((rows) => { if (!cancelled) setCompanyAssignments(rows); })
      .catch(() => { if (!cancelled) setResourceError(t("studio.loadError")); })
      .finally(() => { if (!cancelled) setAssignmentsLoading(false); });
    return () => { cancelled = true; };
  }, [selectedId, selectedTenantId, tab, previewRefreshNonce, t]);

  useEffect(() => {
    setOrgMatrix([]);
    if (!selectedTenantId || tab !== "access") return;
    let cancelled = false;
    setMatrixLoading(true);
    readStudio<TenantResolvedTemplate[]>({ kind: "matrix", templateId: selectedId, tenantId: selectedTenantId })
      .then((matrix) => { if (!cancelled) setOrgMatrix(matrix); })
      .catch(() => { if (!cancelled) setResourceError(t("studio.loadError")); })
      .finally(() => { if (!cancelled) setMatrixLoading(false); });
    return () => { cancelled = true; };
  }, [selectedTenantId, selectedId, tab, previewRefreshNonce, t]);

  const fields = templateDraftFields(selectedId, Boolean(selectedTenantId));
  const draft: TemplateDraftDefinition = Object.fromEntries(fields.map((field) => [field,
    selectedTenantId ? ({ subject: orgEditSubject, bodyText: orgEditBodyText, heading: orgEditHeading, accentColor: orgEditAccent }[field as "subject" | "bodyText" | "heading" | "accentColor"] ?? "")
    : ({ subject: editSubject, headline: editHeadline, bodyText: editBodyText, heading: editHeading }[field as "subject" | "headline" | "bodyText" | "heading"] ?? "")
  ]));
  const savedDefinition = selectedTenantId ? orgDetail?.resolved?.effectiveDefinition : masterTpl?.definition;
  const dirty = !detailLoading && (Object.entries(draft).some(([key, value]) => value !== (savedDefinition?.[key] ?? "")) || (!selectedTenantId && masterTpl !== null && (editDescription !== masterTpl.description || editCompanyEditable !== masterTpl.companyEditable)));
  dirtyRef.current = dirty;
  const draftKey = JSON.stringify(draft);
  const sampleKey = JSON.stringify(sample);

  // The selected request already includes the first preview; debounce subsequent edits.
  useEffect(() => {
    if (detailLoading || loadError) return;
    if (skipInitialPreview.current) { skipInitialPreview.current = false; return; }
    let cancelled = false;
    setPreviewLoading(true);
    setPreviewError(null);
    const timer = setTimeout(() => {
      readStudio<TemplatePreview>({ kind: "preview", templateId: selectedId, sample: JSON.parse(sampleKey), tenantId: selectedTenantId, draft: dirty ? JSON.parse(draftKey) : undefined })
        .then((next) => { if (!cancelled) setPreview(next); })
        .catch(() => { if (!cancelled) setPreviewError(t("studio.previewError")); })
        .finally(() => { if (!cancelled) setPreviewLoading(false); });
    }, 300);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [selectedId, sampleKey, selectedTenantId, previewRefreshNonce, draftKey, dirty, detailLoading, loadError, t]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const orgMatrixById = useMemo(() => {
    const map = new Map<string, TenantResolvedTemplate>();
    for (const item of orgMatrix) {
      map.set(item.template.id, item);
    }
    return map;
  }, [orgMatrix]);

  const filteredCatalog = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    return TEMPLATE_CATALOG.filter((item) => {
      if (channelFilter === "attention") {
        const state = waApprovals[item.id]?.state;
        if (!state || !["not_found", "rejected", "pending"].includes(state)) return false;
      } else if (channelFilter !== "all" && item.channel !== channelFilter) return false;
      if (!q) return true;
      return (
        item.label.toLowerCase().includes(q) ||
        item.id.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q)
      );
    });
  }, [channelFilter, catalogSearch, waApprovals]);

  const scopeOptions = useMemo(
    () => [
      { value: "", label: t("studio.defaults") },
      ...organizations.map((org) => ({
        value: org.tenantId,
        label: org.ntn ? `${org.companyName} (NTN: ${org.ntn})` : org.companyName,
      })),
    ],
    [organizations, t],
  );

  const filteredAssignments = useMemo(() => {
    const q = assignmentSearch.trim().toLowerCase();
    if (!q) return companyAssignments;
    return companyAssignments.filter(
      (row) =>
        row.companyName.toLowerCase().includes(q) ||
        row.ntn.toLowerCase().includes(q) ||
        row.tenantId.toLowerCase().includes(q),
    );
  }, [companyAssignments, assignmentSearch]);

  function requestSelection(next: { id?: TemplateId; tenant?: string; preferApproved?: boolean }) {
    selectionGeneration.current += 1;
    setCheckingApproved(false);
    if (savingMaster || savingOrg || sending || linkingAccount) return;
    if (dirty) { setPendingSelection(next); return; }
    applySelection(next);
  }
  function applySelection(next: { id?: TemplateId; tenant?: string; preferApproved?: boolean }) {
    const generation = ++selectionGeneration.current;
    setCheckingApproved(false);
    const changedId = next.id !== undefined && next.id !== selectedId;
    const changedTenant = next.tenant !== undefined && next.tenant !== selectedTenantId;
    if (changedId || changedTenant) { setDetailLoading(true); setPreview(null); dirtyRef.current = false; }
    if (next.id) setSelectedId(next.id);
    if (changedTenant) { setWaSnapshot(null); setPlatformSnapshot(null); setWaApprovals({}); setSelectedTenantId(next.tenant!); }
    setSelectedMetaKey(null);
    setResult(null); setLibraryOpen(false); setTab("content");
    const id = next.id;
    if (!next.preferApproved || !id || !id.startsWith("wa_") || ["wa_signup_otp", "wa_password_reset_otp", "wa_password_changed"].includes(id)) return;
    setCheckingApproved(true);
    void (async () => {
      let links = waLinks[id] ?? [];
      if (linkOptionsLoading) {
        try { links = (await readStudio<{ links: WhatsAppTemplateAccountLinks }>({ kind: "whatsapp-accounts" }, AbortSignal.timeout(10_000))).links[id] ?? []; } catch { /* The current and platform accounts can still be checked. */ }
      }
      return findApprovedTemplateAccount({
        templateId: id, currentTenantId: selectedTenantId, links: templateAccountVersions(id, links, companySnapshots),
        loadSnapshot: tenantId => {
          const existing = tenantId === selectedTenantId ? waSnapshot : tenantId === "" ? platformSnapshot : null;
          return existing ? Promise.resolve(existing) : readStudio<WhatsAppTemplateSnapshot>({ kind: "whatsapp-sync", tenantId }, AbortSignal.timeout(10_000));
        },
      });
    })().then(tenantId => {
      if (generation !== selectionGeneration.current || dirtyRef.current) return;
      if (tenantId !== null && tenantId !== selectedTenantId) applySelection({ tenant: tenantId });
    }).catch(() => { /* Keep the current account if the lookup cannot be completed. */ })
      .finally(() => { if (generation === selectionGeneration.current) setCheckingApproved(false); });
  }
  function selectTemplate(id: TemplateId) {
    if (id === selectedId && dirty) { setLibraryOpen(false); return; }
    requestSelection({ id, preferApproved: true });
  }

  function handleLinkWhatsAppNumber(target: string) {
    if (!target || dirty) return;
    if (waLinks[selectedId]?.some(link => link.tenantId === target)) {
      if (selectedTenantId !== target) requestSelection({ tenant: target });
      return;
    }
    startLinkAccount(async () => {
      const result = await linkSuperadminWhatsAppTemplate({ templateId: selectedId, tenantId: target });
      if (!result.ok) { toast.error(result.message); return; }
      setWaLinks(current => ({ ...current, [selectedId]: [...(current[selectedId] ?? []).filter(link => link.tenantId !== result.link.tenantId), result.link].sort((a, b) => a.companyName.localeCompare(b.companyName)) }));
      setLinkTargets(current => ({ ...current, [selectedId]: "" }));
      toast.success(t("studio.metaLinked"));
      if (selectedTenantId !== result.link.tenantId) applySelection({ tenant: result.link.tenantId });
      else { forceSync.current = true; setSyncNonce(n => n + 1); }
    });
  }

  function handleSaveMaster() {
    startSaveMaster(async () => {
      const hasBodyText =
        selectedId.startsWith("doc_email_") ||
        selectedId.startsWith("col_email_") ||
        selectedId === "col_wa_invoice_dispatch";
      const res = await saveMasterTemplateDetails({
        id: selectedId,
        description: editDescription,
        subject: fields.includes("subject") ? editSubject : undefined,
        headline: fields.includes("headline") ? editHeadline : undefined,
        bodyText: hasBodyText ? editBodyText : undefined,
        heading: fields.includes("heading") ? editHeading : undefined,
        companyEditable:
          masterTpl?.grantPolicy === "platform_only" ? false : editCompanyEditable,
      });
      if (res.ok) {
        if (res.template) setMasterTpl(res.template);
        selectedCache.current.clear();
        setPreviewRefreshNonce((n) => n + 1);
        setDetailRefreshNonce(n => n + 1);
        toast.success(res.message);
      } else {
        toast.error(res.message);
      }
    });
  }

  function handleToggleCompanyGrant(tenantId: string, enabled: boolean) {
    setCompanyAssignments((curr) =>
      curr.map((r) => (r.tenantId === tenantId ? { ...r, granted: enabled } : r)),
    );
    startToggleGrant(async () => {
      const res = await setSuperadminCompanyTemplateGrant({
        tenantId,
        templateId: selectedId,
        granted: enabled,
      });
      if (!res.ok) {
        toast.error(res.message ?? "Could not update grant.");
        selectedCache.current.clear();
        setPreviewRefreshNonce((n) => n + 1);
        return;
      }
      toast.success(enabled ? "Template granted to organization." : "Template revoked from organization.");
      selectedCache.current.clear();
      setPreviewRefreshNonce((n) => n + 1);
    });
  }

  function handleBulkGrant(enabled: boolean) {
    const targetIds = filteredAssignments.map((r) => r.tenantId);
    if (targetIds.length === 0) return;
    startToggleGrant(async () => {
      const res = await bulkSetTemplateCompanyGrants({
        templateId: selectedId,
        tenantIds: targetIds,
        granted: enabled,
      });
      if (res.ok) {
        toast.success(res.message);
        selectedCache.current.clear();
        setPreviewRefreshNonce((n) => n + 1);
      } else {
        toast.error(res.message);
      }
    });
  }

  function handleSaveOrgOverride() {
    if (!selectedTenantId) return;
    startSaveOrg(async () => {
      const res = await saveSuperadminTenantTemplateOverride({
        tenantId: selectedTenantId,
        templateId: selectedId,
        subject: channel === "email" ? orgEditSubject : undefined,
        bodyText:
          channel === "email" || selectedId === "col_wa_invoice_dispatch"
            ? orgEditBodyText
            : undefined,
        heading: channel === "invoice" ? orgEditHeading : undefined,
        accentColor: channel === "invoice" && orgEditAccent ? orgEditAccent : undefined,
      });
      if (res.ok) {
        toast.success(res.message);
        selectedCache.current.clear();
        setPreviewRefreshNonce((n) => n + 1);
        setDetailRefreshNonce(n => n + 1);
      } else {
        toast.error(res.message);
      }
    });
  }

  function handleResetOrgOverride() {
    if (!selectedTenantId) return;
    startSaveOrg(async () => {
      const res = await resetSuperadminTenantTemplateOverride({
        tenantId: selectedTenantId,
        templateId: selectedId,
      });
      if (res.ok) {
        toast.success(res.message);
        selectedCache.current.clear();
        setPreviewRefreshNonce((n) => n + 1);
        setDetailRefreshNonce(n => n + 1);
      } else {
        toast.error(res.message);
      }
    });
  }

  function sendTest() {
    setResult(null);
    startSend(async () => {
      const outcome = await sendTemplateTest({
        templateId: selectedId,
        email: channel === "email" ? recipientEmail : undefined,
        phone: channel === "whatsapp" ? recipientPhone : undefined,
        tenantId: selectedTenantId || undefined,
        sample,
      });
      setResult(outcome);
      if (outcome.ok) toast.success(outcome.message);
      else toast.error(outcome.message);
    });
  }

  const isGovernableForCompanies = masterTpl?.grantPolicy !== "platform_only";
  const currentOrgResolved = orgDetail?.resolved ?? orgMatrixById.get(selectedId) ?? null;
  const grantedCount = assignmentCounts?.granted ?? 0;
  const canEdit = Boolean(masterTpl) && (!selectedTenantId || Boolean(
    isGovernableForCompanies && currentOrgResolved?.granted && currentOrgResolved.template.companyEditable,
  ));
  const fieldLabels = {
    subject: t("studio.emailSubject"), headline: t("studio.emailHeadline"),
    bodyText: channel === "whatsapp" ? t("studio.waBody") : t("studio.emailBody"),
    heading: t("studio.heading"), accentColor: t("studio.accentColor"),
  };
  const fieldSetters = selectedTenantId
    ? { subject: setOrgEditSubject, headline: setEditHeadline, bodyText: setOrgEditBodyText, heading: setOrgEditHeading, accentColor: setOrgEditAccent }
    : { subject: setEditSubject, headline: setEditHeadline, bodyText: setEditBodyText, heading: setEditHeading, accentColor: setOrgEditAccent };

  function insertVariable(variable: string) {
    const input = activeTextField.current;
    const field = input?.dataset.templateField as keyof TemplateDraftDefinition | "description" | undefined;
    if (!input || !field) return;
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? start;
    const token = `{{${variable}}}`;
    const next = input.value.slice(0, start) + token + input.value.slice(end);
    if (field === "description") setEditDescription(next);
    else fieldSetters[field](next);
    requestAnimationFrame(() => { input.focus(); input.setSelectionRange(start + token.length, start + token.length); });
  }

  const linkedAccounts = waLinks[selectedId] ?? [];
  const availableAccounts = templateAccountVersions(selectedId, linkedAccounts, companySnapshots);
  const currentCompanyAvailable = Boolean(selectedTenantId && waSnapshot?.account.source === "own" && !waSnapshot.error && waSnapshot.templates.some(item => item.name === waSnapshot.names[selectedId]));
  const isCompanyAlreadyLinked = (tenantId: string) => Boolean(
    tenantId && (
      linkedAccounts.some(link => link.tenantId === tenantId) ||
      availableAccounts.some(account => account.tenantId === tenantId) ||
      (tenantId === selectedTenantId && currentCompanyAvailable)
    )
  );
  const linkTarget = linkTargets[selectedId] ?? "";
  const chosenAccount = waAccountOptions.find(account => account.tenantId === linkTarget);
  const targetAlreadyLinked = isCompanyAlreadyLinked(linkTarget);
  const platformVersion = selectedTenantId ? platformSnapshot : waSnapshot;

  const editor = <div className="studio-editor min-w-0 space-y-5 p-4" onFocusCapture={(event) => {
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) activeTextField.current = event.target;
  }}>
    {!selectedMeta && selectedId.startsWith("wa_") && !["wa_signup_otp", "wa_password_reset_otp", "wa_password_changed"].includes(selectedId) ? <div className="min-w-0 space-y-3">
      <h3 className="text-[13px] font-semibold">{t("studio.metaVersions")}</h3>
      <div className="divide-y divide-[var(--color-border-subtle)] rounded-xl border border-[var(--color-border-subtle)]">
        <div className="flex min-w-0 items-center gap-2 px-3 py-2.5">
          <div className="min-w-0 flex-1"><p className="text-xs font-medium">{t("studio.metaPlatform")}</p>{platformVersion?.account.phone ? <p dir="ltr" className="mt-1 text-start text-xs text-muted-foreground tabular-nums">{platformVersion.account.phone}</p> : null}{platformVersion && !platformVersion.error && platformVersion.approvals[selectedId] ? <MetaTemplateStatusBadge approval={platformVersion.approvals[selectedId]!} size="xs" className="mt-1" /> : null}</div>
          {selectedTenantId ? <Button type="button" variant="ghost" className="min-h-11 shrink-0 px-2 text-xs" onClick={() => requestSelection({ tenant: "" })}>{t("studio.metaView")}</Button> : <span className="shrink-0 text-xs font-medium text-[var(--color-forest)] dark:text-primary">{t("studio.metaViewing")}</span>}
        </div>
        {availableAccounts.map(account => <div key={account.tenantId} className="flex min-w-0 items-center gap-2 px-3 py-2.5"><div className="min-w-0 flex-1"><p className="break-words text-xs font-medium">{account.companyName}</p>{account.phone ? <p dir="ltr" className="mt-1 text-start text-xs text-muted-foreground tabular-nums">{account.phone}</p> : null}{selectedTenantId === account.tenantId && waSnapshot && !waSnapshot.error && waSnapshot.approvals[selectedId] ? <MetaTemplateStatusBadge approval={waSnapshot.approvals[selectedId]!} size="xs" className="mt-1" /> : null}</div>{selectedTenantId === account.tenantId ? <span className="shrink-0 text-xs font-medium text-[var(--color-forest)] dark:text-primary">{t("studio.metaViewing")}</span> : <Button type="button" variant="ghost" className="min-h-11 shrink-0 px-2 text-xs" onClick={() => requestSelection({ tenant: account.tenantId })}>{t("studio.metaView")}</Button>}</div>)}
      </div>
      <FieldLabel htmlFor="studio-whatsapp-account">{t("studio.metaAddNumber")}</FieldLabel>
      <ErpDropdown id="studio-whatsapp-account" aria-label={t("studio.metaLinkLabel")} searchable loading={linkOptionsLoading} value={linkTarget} options={waAccountOptions.map(account => {
        const isLinked = isCompanyAlreadyLinked(account.tenantId);
        return {
          value: account.tenantId,
          label: isLinked ? `${account.companyName} (${t("studio.metaLinkStatus")})` : account.companyName,
          description: account.phone,
        };
      })} onChange={value => setLinkTargets(current => ({ ...current, [selectedId]: value }))} placeholder={t("studio.metaLinkChoose")} truncateLabel className="min-h-11 w-full rounded-xl text-sm" />
      {chosenAccount?.phone ? <p dir="ltr" className="text-start text-xs text-muted-foreground tabular-nums">{chosenAccount.phone}</p> : null}
      {linkTarget && !targetAlreadyLinked ? <Button type="button" variant="outline" disabled={linkingAccount || dirty} onClick={() => handleLinkWhatsAppNumber(linkTarget)} className="min-h-11 w-full rounded-xl text-xs">{linkingAccount ? t("studio.metaLinking") : t("studio.metaLinkAction")}</Button> : null}
    </div> : null}
    {selectedTenantId && currentOrgResolved?.hasOverride ? (
      <Button type="button" variant="outline" onClick={handleResetOrgOverride} disabled={savingOrg} className="min-h-11 w-full rounded-xl text-xs">
        <RotateCcw className="size-3.5" />{t("studio.resetDefaults")}
      </Button>
    ) : null}
    {channel === "whatsapp" && fields.length === 0 ? <p className="flex items-start gap-2 border-t border-[var(--color-border-subtle)] pt-4 text-xs leading-relaxed text-muted-foreground"><MessageCircle aria-hidden className="mt-0.5 size-3.5 shrink-0" />{t("studio.metaWordingHint")}</p> : null}
    {!canEdit && fields.length > 0 ? <p className="text-sm leading-relaxed text-muted-foreground">{t("studio.overrideLocked")}</p> : null}
    <FieldGroup className="gap-4">
      {fields.map(field => <Field key={field}>
        <FieldLabel htmlFor={`studio-${field}`}>{fieldLabels[field]}</FieldLabel>
        {field === "bodyText" ? <Textarea id={`studio-${field}`} data-template-field={field} dir="auto" rows={6} disabled={!canEdit} value={draft[field] ?? ""} onChange={event => fieldSetters[field](event.target.value)} maxLength={20000} className="min-h-36 resize-y rounded-xl text-sm leading-relaxed" />
          : <Input id={`studio-${field}`} data-template-field={field} dir="auto" disabled={!canEdit} value={draft[field] ?? ""} onChange={event => fieldSetters[field](event.target.value)} maxLength={field === "heading" ? 80 : field === "accentColor" ? 16 : 200} placeholder={field === "accentColor" ? "#1F4A3A" : undefined} className="min-h-11 rounded-xl text-sm" />}
      </Field>)}
    </FieldGroup>
    {masterTpl && !selectedTenantId && isGovernableForCompanies ? <div className="flex min-h-11 items-center justify-between gap-4 border-t border-[var(--color-border-subtle)] pt-4"><span className="text-[13px] font-medium">{t("studio.allowOverrides")}</span><GrantToggleSwitch checked={editCompanyEditable} disabled={savingMaster} label={t("studio.allowOverrides")} onCheckedChange={setEditCompanyEditable} /></div> : null}
    {masterTpl && canEdit && fields.length > 0 && masterTpl.variables.length > 0 ? <div><p className="mb-2 text-xs font-semibold text-muted-foreground">{t("studio.variables")}</p><div className="flex flex-wrap gap-1.5">{masterTpl.variables.map(variable => <button key={variable} type="button" onMouseDown={event => event.preventDefault()} onClick={() => insertVariable(variable)} className="min-h-9 max-w-full cursor-pointer break-all rounded-lg bg-muted px-2.5 py-1.5 font-mono text-[11px] text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring">{`{{${variable}}}`}</button>)}</div></div> : null}
    {fields.length === 0 && channel !== "whatsapp" ? <p className="text-sm leading-relaxed text-muted-foreground">{t("studio.fixed")}</p> : null}
    {masterTpl && !selectedTenantId ? <details className="border-t border-[var(--color-border-subtle)] pt-2"><summary className="flex min-h-11 cursor-pointer items-center gap-2 text-xs font-medium text-muted-foreground"><ChevronDown className="size-3.5" />{t("studio.details")}</summary><Field><FieldLabel htmlFor="studio-description">{t("studio.description")}</FieldLabel><Textarea id="studio-description" data-template-field="description" dir="auto" value={editDescription} onChange={event => setEditDescription(event.target.value)} maxLength={240} rows={3} className="rounded-xl text-sm" /></Field><code className="mt-3 block break-all text-[11px] text-muted-foreground">{selectedId}</code></details> : null}
    {orgDetail && orgDetail.customItems.length > 0 ? <details className="border-t border-[var(--color-border-subtle)] pt-2"><summary className="flex min-h-11 cursor-pointer items-center gap-2 text-xs font-semibold"><ChevronDown className="size-3.5" />{t("studio.savedCompanyTemplates")} <span className="text-muted-foreground tabular-nums">{orgDetail.customItems.length}</span></summary><ul className="divide-y divide-[var(--color-border-subtle)]">{orgDetail.customItems.map(item => <li key={item.id} className="py-3"><p className="text-sm font-medium">{item.name}</p><p className="mt-1 text-xs text-muted-foreground">{item.sublabel}</p></li>)}</ul></details> : null}
  </div>;
  const access = <>
            {/* 3. Multi-Company Assignment Matrix (When in Platform Master mode & governable) */}
            {!selectedTenantId && isGovernableForCompanies ? (
              <section className="min-w-0 bg-card p-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-semibold sm:text-lg">
                        {t("studio.access")}
                      </h2>
                      <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-foreground">
                        {assignmentCounts ? `${grantedCount} / ${assignmentCounts.total} ${t("studio.granted")}` : t("studio.loadingAccess")}
                      </span>

                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={togglingGrant || assignmentsLoading || filteredAssignments.length === 0}
                      onClick={() => handleBulkGrant(true)}
                      className="h-9 text-xs"
                    >
                      {t("studio.grantAll")} ({filteredAssignments.length})
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={togglingGrant || assignmentsLoading || filteredAssignments.length === 0}
                      onClick={() => setBulkConfirm(true)}
                      className="h-9 text-xs"
                    >
                      {t("studio.revokeResults")} ({filteredAssignments.length})
                    </Button>
                  </div>
                </div>

                <div className="mt-4">
                  <div className="relative max-w-sm">
                    <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      value={assignmentSearch}
                      onChange={(e) => setAssignmentSearch(e.target.value)}
                      placeholder={t("studio.searchCompanies")}
                      className="min-h-11 rounded-xl ps-9 text-sm"
                      aria-label={t("studio.searchCompanies")}
                    />
                  </div>
                </div>

                {assignmentsLoading ? (
                  <p className="mt-4 text-sm text-muted-foreground">{t("studio.loadingAccess")}</p>
                ) : filteredAssignments.length === 0 ? (
                  <p className="mt-4 text-sm text-muted-foreground">{t("studio.noCompanies")}</p>
                ) : (
                  <StudioAssignments rows={filteredAssignments} disabled={togglingGrant} onToggle={handleToggleCompanyGrant} onManage={tenant => { requestSelection({ tenant }); setTab("content"); }} />
                )}
              </section>
            ) : null}


    {selectedTenantId ? matrixLoading ? <p role="status" className="p-5 text-sm text-muted-foreground">{t("studio.loadingAccess")}</p> : orgMatrix.length ? <CompanyCentralTemplateGovernanceCard key={`${selectedTenantId}:${selectedId}:${channel}`} tenantId={selectedTenantId} initialMatrix={orgMatrix} compact initialChannel={channel} selectedTemplateId={selectedId} platformApprovals={platformSnapshot?.approvals} onGrantChanged={(templateId, granted) => { selectedCache.current.clear(); setOrgMatrix((items) => items.map((item) => item.template.id === templateId ? { ...item, granted } : item)); if (templateId === selectedId) setOrgDetail((detail) => detail?.resolved ? { ...detail, resolved: { ...detail.resolved, granted } } : detail); }} /> : null : null}
    {!selectedTenantId && !isGovernableForCompanies ? <p className="p-6 text-muted-foreground">{t("studio.platformOnly")}</p> : null}
  </>;
  const testPanel = <>
            <section className="min-w-0 bg-card p-5">
              <h2 className="text-base font-semibold sm:text-lg">
                {channel === "invoice" ? t("studio.sampleValues") : t("studio.sendTest")}
              </h2>
              <FieldGroup className="mt-4 grid grid-cols-1 gap-4">
                {channel === "email" ? (
                  <Field>
                    <FieldLabel htmlFor="test-email">{t("studio.recipientEmail")}</FieldLabel>
                    <Input
                      id="test-email"
                      type="email"
                      autoComplete="off"
                      value={recipientEmail}
                      onChange={(e) => setRecipientEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="min-h-11 text-base"
                    />
                  </Field>
                ) : channel === "whatsapp" ? (
                  <Field>
                    <FieldLabel htmlFor="test-phone">{t("studio.recipientPhone")}</FieldLabel>
                    <Input
                      id="test-phone"
                      type="tel"
                      inputMode="tel"
                      autoComplete="off"
                      value={recipientPhone}
                      onChange={(e) => setRecipientPhone(e.target.value)}
                      placeholder="03xx xxxxxxx"
                      className="min-h-11 text-base"
                    />
                  </Field>
                ) : null}
                {documentSampleFields ? (
                  <>
                    <Field>
                      <FieldLabel htmlFor="sample-doc-number">{t("studio.sampleNumber")}</FieldLabel>
                      <Input
                        id="sample-doc-number"
                        value={sample.documentNumber ?? ""}
                        onChange={(e) => setSample({ ...sample, documentNumber: e.target.value })}
                        maxLength={40}
                        className="min-h-11 text-base"
                      />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor="sample-total">{t("studio.sampleTotal")}</FieldLabel>
                      <Input
                        id="sample-total"
                        value={sample.totalFormatted ?? ""}
                        onChange={(e) => setSample({ ...sample, totalFormatted: e.target.value })}
                        maxLength={40}
                        className="min-h-11 text-base"
                      />
                    </Field>
                    <Field >
                      <FieldLabel htmlFor="sample-party-company">{t("studio.sampleParty")}</FieldLabel>
                      <Input
                        id="sample-party-company"
                        value={sample.partyOrCompanyName ?? ""}
                        onChange={(e) => setSample({ ...sample, partyOrCompanyName: e.target.value })}
                        maxLength={120}
                        className="min-h-11 text-base"
                      />
                    </Field>
                  </>
                ) : (
                  <>
                    <Field>
                      <FieldLabel htmlFor="sample-name">{t("studio.sampleName")}</FieldLabel>
                      <Input
                        id="sample-name"
                        value={sample.name}
                        onChange={(e) => setSample({ ...sample, name: e.target.value })}
                        maxLength={80}
                        className="min-h-11 text-base"
                      />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor="sample-company">{t("studio.sampleCompany")}</FieldLabel>
                      <Input
                        id="sample-company"
                        value={sample.companyName}
                        onChange={(e) => setSample({ ...sample, companyName: e.target.value })}
                        maxLength={120}
                        className="min-h-11 text-base"
                      />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor="sample-role">{t("studio.sampleRole")}</FieldLabel>
                      <ErpDropdown
                        id="sample-role"
                        value={sample.role}
                        onChange={(v) => setSample({ ...sample, role: v as "admin" | "staff" })}
                        options={ROLE_OPTIONS}
                        size="md"
                        className={cn(PLATFORM_TOOLBAR_CONTROL, "w-full rounded-xl! px-3")}
                      />
                    </Field>
                  </>
                )}
              </FieldGroup>

              {channel !== "invoice" ? (
                <div className="mt-5 flex flex-col gap-3 sm:mt-6 sm:flex-row sm:flex-wrap sm:items-center">
                  <Button type="button" onClick={sendTest} disabled={sending || dirty || detailLoading || (channel === "email" ? !recipientEmail.trim() : !recipientPhone.trim())} className="studio-primary min-h-11 w-full rounded-xl">
                    <Send className="size-4" />{sending ? t("studio.sending") : t("studio.sendTest")}
                  </Button>
                  {result ? (
                    <p
                      role="status"
                      className={cn("text-sm", result.ok ? "text-[var(--color-success)]" : "text-destructive")}
                    >
                      {result.message}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </section>
  </>;
  const platformOnly = !selectedMeta && ["wa_signup_otp", "wa_password_reset_otp", "wa_password_changed"].includes(selectedId);
  const activeSnapshot = platformOnly && selectedTenantId ? platformSnapshot : waSnapshot;
  const knownName = !selectedMeta ? activeSnapshot?.names[selectedId] : undefined;
  const matching = knownName ? activeSnapshot?.templates.filter(item => item.name === knownName) ?? [] : [];
  const knownMeta = preferredSyncedTemplate(matching, catalogTemplateLanguage(selectedId));
  const activeMeta = selectedMeta ?? knownMeta;
  const extraMetaItems = (waSnapshot?.templates ?? []).filter(item => {
    const ids = Object.entries(waSnapshot?.names ?? {}).filter(([, name]) => name === item.name).map(([id]) => id);
    return !ids.some(id => {
      if (selectedTenantId && ["wa_signup_otp", "wa_password_reset_otp", "wa_password_changed"].includes(id)) return false;
      const preferred = syncedTemplateForCatalogId(id, item.name, waSnapshot?.templates ?? []);
      return preferred?.id === item.id && preferred.language === item.language;
    });
  });
  const metaItems = extraMetaItems.filter(item => {
    if (channelFilter !== "all" && channelFilter !== "whatsapp" && channelFilter !== "attention") return false;
    if (channelFilter === "attention" && syncedTemplateApproval(item).state === "approved") return false;
    const q = catalogSearch.trim().toLowerCase();
    return !q || `${item.name} ${item.language} ${item.status}`.toLowerCase().includes(q);
  });
  const library = <StudioLibrary items={filteredCatalog} selectedId={selectedId} search={catalogSearch} onSearch={setCatalogSearch} channel={channelFilter} onChannel={setChannelFilter} onSelect={selectTemplate} matrix={orgMatrixById} companySelected={Boolean(selectedTenantId)} approvals={waApprovals} approvalsLoading={approvalsLoading} approvalsUnavailable={approvalsUnavailable} metaItems={metaItems} metaCount={extraMetaItems.length} metaAttentionCount={extraMetaItems.filter(item => syncedTemplateApproval(item).state !== "approved").length} selectedMetaKey={selectedMetaKey} onSelectMeta={(item: SyncedMetaTemplate) => { selectionGeneration.current += 1; setCheckingApproved(false); if (linkingAccount) return; if (dirty) { toast.error(t("studio.unsaved")); return; } setSelectedMetaKey(`${item.id}:${item.language}`); setLibraryOpen(false); setTab("content"); }} />;
  const busy = savingMaster || savingOrg;
  const previewStatus = previewLoading || detailLoading ? t("studio.updating") : dirty ? t("studio.draftPreview") : t("studio.savedPreview");
  const metaApproval = selectedMeta ? syncedTemplateApproval(selectedMeta) : waApprovals[selectedId];
  const shownPreview = activeMeta ? syncedTemplatePreview(activeMeta, activeSnapshot?.account.companyName || "Amekit Sales and Collect") : selectedId.startsWith("wa_") ? null : preview;
  const inspector = selectedMeta ? <div className="p-5 text-sm leading-relaxed text-muted-foreground">{t("studio.metaViewOnly")}</div> : <Tabs value={tab} onValueChange={value => { const next = String(value); if (next === "access" && tab !== "access") { if (selectedTenantId) setMatrixLoading(true); else setAssignmentsLoading(true); } setTab(next); }} className="min-h-0 flex-1 gap-0">
    <div className="shrink-0 border-b border-[var(--color-border-subtle)] px-5">
      <TabsList variant="line" className="h-14! w-full justify-start gap-4 p-0">
        <TabsTrigger value="content" className="studio-tab min-h-11 flex-none rounded-none px-0">{t("studio.content")}</TabsTrigger>
        <TabsTrigger value="access" className="studio-tab min-h-11 flex-none rounded-none px-0">{t("studio.accessShort")}{isGovernableForCompanies && !selectedTenantId ? <span className="text-[11px] tabular-nums text-muted-foreground">{assignmentCounts ? `${grantedCount}/${assignmentCounts.total}` : "…"}</span> : null}</TabsTrigger>
        <TabsTrigger value="test" className="studio-tab min-h-11 flex-none rounded-none px-0">{t("studio.test")}</TabsTrigger>
      </TabsList>
    </div>
    {loadError ? <div role="alert" className="p-5 text-sm text-destructive">{loadError}<Button variant="outline" onClick={() => setDetailRefreshNonce(n => n + 1)}>{t("studio.retry")}</Button></div> : detailLoading ? <div role="status" className="grid min-h-60 flex-1 place-items-center text-sm text-muted-foreground">{t("studio.loading")}</div> : <>
      <TabsContent value="content" className="studio-inspector-scroll min-h-0 overflow-y-auto scrollbar-hide">{editor}</TabsContent>
      <TabsContent value="access" className="studio-inspector-scroll min-h-0 overflow-y-auto scrollbar-hide">{access}</TabsContent>
      <TabsContent value="test" className="studio-inspector-scroll min-h-0 overflow-y-auto scrollbar-hide">{testPanel}</TabsContent>
    </>}
    {dirty || (tab === "content" && Boolean(masterTpl) && (!selectedTenantId || (canEdit && fields.length > 0))) ? <footer className="mt-auto flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-[var(--color-border-subtle)] bg-card p-4">
      <span role="status" className={cn("text-xs", dirty ? "text-amber-700 dark:text-amber-300" : "text-muted-foreground")}>{dirty ? t("studio.unsaved") : t("studio.allSaved")}</span>
      <div className="flex gap-2"><Button variant="outline" disabled={!dirty || busy} onClick={() => { selectedCache.current.clear(); setDetailRefreshNonce(n => n + 1); }} className="min-h-11 rounded-xl px-3 text-xs">{t("studio.discardShort")}</Button><Button disabled={!dirty || busy || !canEdit} onClick={selectedTenantId ? handleSaveOrgOverride : handleSaveMaster} className="studio-primary min-h-11 rounded-xl px-3 text-xs">{busy ? t("studio.saving") : t("studio.save")}</Button></div>
    </footer> : null}
  </Tabs>;

  return (
    <div dir={dir} className="template-studio flex min-h-0 min-w-0 flex-col lg:h-full">
      <h1 className="sr-only">{t("studio.title")}</h1>
      <SuperadminHeaderActions>
        <div dir={dir} className="flex w-full min-w-0 items-center gap-2 pb-2 md:w-auto md:pb-0">
          {channel === "whatsapp" ? <>
            <Popover>
              <PopoverTrigger render={<Button type="button" variant="outline" aria-label={t("studio.metaAccount")} title={t("studio.metaAccount")} className="min-h-11 min-w-11 shrink-0 rounded-xl bg-card px-3 text-xs md:min-h-9 md:min-w-9" />}>
                <MessageCircle aria-hidden className="size-4 shrink-0 text-[var(--color-forest)] dark:text-primary" />
                <span dir="ltr" className="hidden max-w-44 truncate tabular-nums xl:inline">{activeSnapshot?.account.phone || t("studio.metaPhoneUnavailable")}</span>
                <ChevronDown aria-hidden className="hidden size-3.5 xl:block" />
              </PopoverTrigger>
              <PopoverContent align="end" dir={dir} className="w-[min(21rem,calc(100vw-2rem))] gap-3 rounded-2xl p-4">
                <PopoverTitle className="text-sm font-semibold">{t("studio.metaAccount")}</PopoverTitle>
                {activeSnapshot ? <div className="space-y-1 text-xs leading-relaxed text-muted-foreground tabular-nums [overflow-wrap:anywhere]">
                  <p>{activeSnapshot.account.source === "own" ? t("studio.metaCompany") : t("studio.metaPlatform")}: <span dir="ltr">{activeSnapshot.account.phone || t("studio.metaPhoneUnavailable")}</span>{activeSnapshot.account.companyName ? ` · ${activeSnapshot.account.companyName}` : ""}</p>
                  <p>{t("studio.metaWaba")}: <span dir="ltr">{activeSnapshot.account.wabaId || "—"}</span></p>
                  {activeSnapshot.syncedAt ? <p>{t("studio.metaSynced")}: {new Date(activeSnapshot.syncedAt).toLocaleString()}</p> : null}
                  {platformOnly && selectedTenantId ? <p>{t("studio.metaPlatformOnly")}</p> : null}
                </div> : <p className="text-xs text-muted-foreground">{approvalsLoading ? t("loading.menu") : t("studio.metaUnavailable")}</p>}
              </PopoverContent>
            </Popover>
            <Button type="button" variant="outline" size="sm" aria-label={approvalsLoading ? t("studio.metaSyncing") : t("studio.metaSync")} title={approvalsLoading ? t("studio.metaSyncing") : t("studio.metaSync")} disabled={approvalsLoading} onClick={() => { selectionGeneration.current += 1; setCheckingApproved(false); forceSync.current = true; forcePlatformSync.current = Boolean(selectedTenantId && platformOnly); selectedCache.current.clear(); setSyncNonce(n => n + 1); }} className="min-h-11 min-w-11 shrink-0 rounded-xl bg-card px-3 md:min-h-9 md:min-w-9"><RotateCcw className={cn("size-4", approvalsLoading && "animate-spin motion-reduce:animate-none")} /><span className="hidden lg:inline">{approvalsLoading ? t("studio.metaSyncing") : t("studio.metaSync")}</span></Button>
          </> : null}
          <div className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-[var(--color-border-subtle)] bg-card ps-3 md:flex-none">
            <Building2 aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            <ErpDropdown searchable loading={orgsLoading} value={selectedTenantId} options={scopeOptions} onChange={tenant => { if (tenant !== selectedTenantId) requestSelection({ tenant }); }} aria-label={t("studio.scope")} truncateLabel className="min-h-11 w-full border-0! bg-transparent! text-sm md:w-64" />
          </div>
        </div>
      </SuperadminHeaderActions>
      {resourceError ? <p role="alert" className="mb-2 text-sm text-destructive">{resourceError}<Button variant="ghost" onClick={() => { setResourceError(null); setResourceRefreshNonce(n => n + 1); setPreviewRefreshNonce(n => n + 1); }}>{t("studio.retry")}</Button></p> : null}
      <div className="studio-frame grid min-h-0 flex-1 overflow-hidden rounded-3xl border border-[var(--color-border-subtle)] bg-card lg:grid-cols-[280px_minmax(0,1fr)] xl:grid-cols-[280px_minmax(0,1fr)_300px] 2xl:grid-cols-[340px_minmax(0,1fr)_320px]">
        <aside aria-label={t("studio.library")} className="hidden min-h-0 border-e border-[var(--color-border-subtle)] lg:flex lg:flex-col">{library}</aside>
        <section aria-label={t("studio.preview")} className="studio-preview-pane flex min-h-0 min-w-0 flex-col bg-[var(--studio-stage)]">
          <header className="studio-preview-header shrink-0 border-b border-[var(--color-border-subtle)] bg-card">
            <div className="studio-header-identity min-w-0">
              <div className="studio-header-meta flex min-w-0 items-center gap-2">
                <p className="min-w-0 truncate text-[11px] leading-4 text-muted-foreground">{selectedMeta ? t("studio.metaOther") : selected.group} · {channel === "invoice" ? t("studio.print") : channel === "email" ? "Email" : "WhatsApp"}</p>
                {metaApproval ? <MetaTemplateStatusBadge approval={metaApproval} size="xs" className="whitespace-nowrap" /> : channel !== "whatsapp" ? <span className="studio-badge shrink-0">{currentOrgResolved?.hasOverride ? t("studio.customized") : t("studio.live")}</span> : null}
                {dirty ? <span className="studio-badge studio-badge-dirty shrink-0">{t("studio.unsaved")}</span> : null}
              </div>
              <h2 title={selectedMeta?.name ?? selected.label} className="mt-1 truncate text-base font-semibold leading-[22px] tracking-tight">{selectedMeta?.name ?? selected.label}{activeMeta ? ` · ${activeMeta.language}` : ""}</h2>
            </div>
            <div className="studio-header-tools flex min-w-0 items-center gap-2">
              <span role="status" title={previewStatus} className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-[11px] text-muted-foreground">
                {previewLoading || detailLoading ? <Loader2 aria-hidden className="size-3.5 animate-spin motion-reduce:animate-none" /> : <span aria-hidden className="size-1.5 rounded-full bg-[var(--color-forest)]" />}
                <span className="studio-preview-status-label">{previewStatus}</span>
              </span>
              {channel === "invoice" ? <div ref={setPrintActionsContainer} className="empty:hidden" /> : null}
              {channel === "email" ? <div role="group" aria-label={t("studio.previewWidth")} className="flex shrink-0 rounded-lg bg-muted p-0.5">{(["desktop", "mobile"] as const).map(device => <button key={device} type="button" aria-pressed={emailDevice === device} onClick={() => setEmailDevice(device)} className={cn("min-h-11 cursor-pointer rounded-md px-2 text-[11px] font-semibold transition-colors md:min-h-8", emailDevice === device ? "bg-card text-foreground shadow-sm" : "text-muted-foreground")}>{device === "desktop" ? t("studio.desktop") : t("studio.mobile")}</button>)}</div> : null}
              <Button variant="outline" size="icon" title={t("studio.library")} aria-label={t("studio.library")} className="min-h-11 min-w-11 rounded-lg md:min-h-9 md:min-w-9 lg:hidden" onClick={() => setLibraryOpen(true)}><Library className="size-4" /></Button>
              <Button variant="outline" size="icon" title={t("studio.settings")} aria-label={t("studio.settings")} className="min-h-11 min-w-11 rounded-lg md:min-h-9 md:min-w-9 xl:hidden" onClick={() => setInspectorOpen(true)}><SlidersHorizontal className="size-4" /></Button>
            </div>
          </header>
          <div className="studio-stage min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-y-contain touch-pan-y [overflow-anchor:none] scrollbar-hide">
            <StudioPreview preview={checkingApproved ? null : shownPreview} selected={selectedMeta?.name ?? selected.label} loading={channel === "whatsapp" ? approvalsLoading || checkingApproved : previewLoading || detailLoading} error={checkingApproved ? null : channel === "whatsapp" && (activeSnapshot?.error || (!activeSnapshot && approvalsUnavailable)) ? activeSnapshot?.error || t("studio.metaUnavailable") : channel === "whatsapp" && knownName && metaApproval?.state === "not_found" ? t("studio.metaNotFound") : selectedMeta ? null : previewError || loadError} actionsContainer={printActionsContainer} emailDevice={emailDevice} onRetry={() => { if (channel === "whatsapp") { forceSync.current = true; forcePlatformSync.current = Boolean(selectedTenantId && platformOnly); setSyncNonce(n => n + 1); } else { setPreviewRefreshNonce(n => n + 1); if (loadError) setDetailRefreshNonce(n => n + 1); } }} />
          </div>
        </section>
        <aside aria-label={t("studio.settings")} className="studio-properties hidden min-h-0 min-w-0 flex-col border-s border-[var(--color-border-subtle)] xl:flex">{!inspectorOpen ? inspector : null}</aside>
      </div>
      <Dialog open={libraryOpen} onOpenChange={setLibraryOpen}><DialogContent className="studio-dialog template-studio flex! h-dvh! w-screen! max-w-none! flex-col gap-0 overflow-hidden rounded-none! p-0! sm:h-[85dvh]! sm:max-w-md! sm:rounded-3xl!"><DialogTitle className="px-5 py-5 text-lg">{t("studio.library")}</DialogTitle>{library}</DialogContent></Dialog>
      <Dialog open={inspectorOpen} onOpenChange={setInspectorOpen}><DialogContent className="studio-dialog template-studio inset-y-0! start-auto! end-0! flex! h-dvh! w-screen! max-w-none! translate-x-0! translate-y-0! flex-col gap-0 overflow-hidden rounded-none! p-0! md:max-w-[400px]!"><DialogTitle className="border-b border-[var(--color-border-subtle)] px-5 py-5 text-lg">{t("studio.settings")}</DialogTitle>{inspectorOpen ? inspector : null}</DialogContent></Dialog>
      <ConfirmDialog open={Boolean(pendingSelection)} onOpenChange={open => { if (!open) setPendingSelection(null); }} title={t("studio.unsaved")} description={t("studio.leaveHelp")} cancelLabel={t("studio.keepEditing")} confirmLabel={t("studio.discard")} confirmVariant="destructive" onConfirm={() => { if (pendingSelection) applySelection(pendingSelection); setPendingSelection(null); }} />
      <ConfirmDialog open={bulkConfirm} onOpenChange={setBulkConfirm} title={t("studio.revokeTitle")} description={`${filteredAssignments.length} ${t("studio.companies")}`} confirmLabel={t("studio.revoke")} confirmVariant="destructive" onConfirm={() => handleBulkGrant(false)} />
    </div>
  );
}
