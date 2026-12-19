"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { Activity, BookOpen, BrainCircuit, Check, ChevronDown, CircleAlert, Download, FileText, FileUp, Loader2, MessageCircle, Minus, Plus, RotateCcw, ShieldCheck, Sparkles, Trash2, Upload, X, type LucideIcon } from "lucide-react";
import { useI18n } from "@/components/language-provider";
import { AppHeaderSlot } from "@/components/app-header-slot";
import { useSetMobileHeaderActions } from "@/components/mobile-header-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import type { WhatsAppAiLatencySummary } from "@/lib/whatsapp/ai/telemetry";
import type { AvatarStyleId } from "@/lib/avatar-styles";
import { buildTestChatSuggestions, formatAiLatency } from "@/lib/whatsapp/ai/test-chat-suggestions";
import { AiTestChatCard, useAiTestChat } from "./ai-test-chat-card";
import { CompanyAiSettingsSkeleton } from "./company-ai-settings-skeleton";

type Behavior = {
  tone: "friendly" | "professional" | "casual" | "formal";
  defaultLanguage: "en" | "ur" | "ur-ar";
  confidenceThreshold: number;
  retrievalCoverageThreshold: number;
  maxReplyChars: number;
  longThreadMessageThreshold: number;
  noPricing: boolean;
  blockedTopics: string[];
  instructions: string;
  notificationEmails: string[];
  handoffTemplateName: string;
  handoffTemplateLanguage: string;
  voiceTranscriptionEnabled: boolean;
  paymentReceiptMode: "off" | "assist_confirm" | "auto_record";
  paymentReceiptAutoConfidence: number;
  handoffSuggestionsEnabled: boolean;
};
type Settings = { tenantId: string; autoReplyEnabled: boolean; behavior: Record<string, unknown>; embeddingProvider: string; embeddingModel: string };
type KnowledgeDocument = { id: string; title: string; sourceKind: "file" | "faq"; activeRevisionId: string | null; status: string; revisions: Array<{ id: string; documentId: string; status: string; filename: string; mimeType: string; chunkCount: number; indexedCount: number; error?: string | null; extractedText?: string | null }> };
type ReadinessReason = "ownAccount" | "webhook" | "replyProvider" | "embeddingProfile";
type Readiness = {
  ownAccountReady: boolean;
  webhookVerified: boolean;
  replyProviderConfigured: boolean;
  embeddingProfileConfigured: boolean;
  visionProviderConfigured?: boolean;
  voiceProviderConfigured?: boolean;
  knowledgeDocuments: number;
  canEnable: boolean;
  reasons: ReadinessReason[];
};
type ReindexState = { profile: { provider: string; model: string }; job: { id: string; status: string; newEmbeddingProvider: string; newEmbeddingModel: string; documentCount: number; error: string | null; updatedAt: string } | null; profiles: Array<{ provider: string; model: string }> };
type LatencySummary = WhatsAppAiLatencySummary & { sampleLimit: number };

const BUCKET = "company-whatsapp-knowledge";
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
const ALLOWED_EXTENSIONS = ["pdf", "docx", "md", "txt"];
type UploadPhase = "preparing" | "uploading" | "finalizing" | "error";
type UploadItem = { id: string; name: string; size: number; phase: UploadPhase; error?: string; replacingId?: string; retryable?: boolean };
type RowBusy = "removing" | "retrying" | "replacing";
const UPLOAD_PHASE_LABEL: Record<Exclude<UploadPhase, "error">, string> = { preparing: "Preparing…", uploading: "Uploading…", finalizing: "Starting to read…" };
const formatBytes = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
function validateUploadFile(file: File): string | null {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (!ALLOWED_EXTENSIONS.includes(ext)) return "Unsupported file type. Use PDF, Word (.docx), Markdown or text.";
  if (file.size === 0) return "This file is empty.";
  if (file.size > MAX_UPLOAD_BYTES) return `This file is ${formatBytes(file.size)}. The limit is 25 MB.`;
  return null;
}
const card = "flex w-full flex-col gap-6 rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card p-5 shadow-sm sm:p-7";
const field = "min-h-11 w-full rounded-xl border border-border bg-[var(--color-field)] px-3 py-2 text-sm outline-none transition focus-visible:ring-2 focus-visible:ring-ring";
let storageClient: SupabaseClient | null = null;
function getStorageClient() {
  if (!storageClient) storageClient = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  return storageClient;
}
async function api<T>(path: string, body?: unknown, apiBase = "/api/company-ai"): Promise<T> {
  const response = await fetch(`${apiBase}/${path}`, { method: body ? "POST" : "GET", headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined, cache: "no-store" });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? "Request failed.");
  return data as T;
}
function Toggle({ checked, disabled, label, onChange }: { checked: boolean; disabled?: boolean; label: string; onChange: (checked: boolean) => void }) {
  return <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} onClick={() => onChange(!checked)} className={cn("relative h-[30px] w-[52px] shrink-0 rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-50", checked ? "bg-[var(--color-forest)]" : "bg-muted-foreground/45")}><span className={cn("absolute top-[3px] size-6 rounded-full bg-white shadow-sm transition-all", checked ? "start-[25px]" : "start-[3px]")} /></button>;
}
function asBehavior(value: Record<string, unknown> | undefined): Behavior {
  return {
    tone: value?.tone === "formal" || value?.tone === "professional" || value?.tone === "casual" ? value.tone : "friendly",
    defaultLanguage: value?.defaultLanguage === "ur" || value?.defaultLanguage === "ur-ar" ? value.defaultLanguage : "en",
    confidenceThreshold: Number(value?.confidenceThreshold ?? 0.7),
    retrievalCoverageThreshold: Number(value?.retrievalCoverageThreshold ?? 0.35),
    maxReplyChars: Number(value?.maxReplyChars ?? 900),
    longThreadMessageThreshold: Number(value?.longThreadMessageThreshold ?? 12),
    noPricing: value?.noPricing === true,
    blockedTopics: Array.isArray(value?.blockedTopics) ? value.blockedTopics.filter((item): item is string => typeof item === "string") : [],
    instructions: typeof value?.instructions === "string" ? value.instructions : "",
    notificationEmails: Array.isArray(value?.notificationEmails) ? value.notificationEmails.filter((item): item is string => typeof item === "string") : [],
    handoffTemplateName: typeof value?.handoffTemplateName === "string" ? value.handoffTemplateName : "erp_ai_handoff",
    handoffTemplateLanguage: typeof value?.handoffTemplateLanguage === "string" ? value.handoffTemplateLanguage : "en",
    voiceTranscriptionEnabled: value?.voiceTranscriptionEnabled !== false,
    paymentReceiptMode:
      value?.paymentReceiptMode === "off" || value?.paymentReceiptMode === "auto_record"
        ? value.paymentReceiptMode
        : "assist_confirm",
    paymentReceiptAutoConfidence: Number(value?.paymentReceiptAutoConfidence ?? 0.9),
    handoffSuggestionsEnabled: value?.handoffSuggestionsEnabled !== false,
  };
}

const TONES: Array<{ id: Behavior["tone"]; label: string; desc: string }> = [
  { id: "friendly", label: "Friendly", desc: "Warm and upbeat" },
  { id: "professional", label: "Professional", desc: "Clear and polite" },
  { id: "casual", label: "Casual", desc: "Short and relaxed" },
  { id: "formal", label: "Formal", desc: "Precise and respectful" },
];
const LENGTHS = [
  { label: "Short", chars: 300, hint: "About 2 lines. Quick and direct." },
  { label: "Medium", chars: 600, hint: "A short paragraph. Good for most chats." },
  { label: "Long", chars: 900, hint: "Detailed answers with extra context." },
] as const;
function nearestLength(chars: number) {
  return LENGTHS.reduce((best, item, index) => (Math.abs(item.chars - chars) < Math.abs(LENGTHS[best].chars - chars) ? index : best), 0);
}
function confidenceWord(pct: number) {
  return pct < 60 ? "Relaxed" : pct < 75 ? "Balanced" : pct < 90 ? "Careful" : "Very careful";
}

function SectionHead({ icon: Icon, title, subtitle }: { icon: LucideIcon; title: string; subtitle?: string }) {
  return <div className="flex items-center gap-3.5"><span className="grid size-11 shrink-0 place-items-center rounded-[14px] bg-[var(--color-violet-soft)] text-[var(--color-ink-solid)]"><Icon className="size-[22px]" /></span><div><h2 className="text-xl font-semibold tracking-tight">{title}</h2>{subtitle ? <p className="mt-0.5 text-sm text-muted-foreground">{subtitle}</p> : null}</div></div>;
}

function OptionCard({ selected, onClick, title, desc, className }: { selected: boolean; onClick: () => void; title: string; desc: string; className?: string }) {
  return <button type="button" aria-pressed={selected} onClick={onClick} className={cn("flex flex-col gap-1 rounded-[18px] border-2 p-4 text-start transition-colors", selected ? "border-[var(--color-forest)] bg-emerald-50 dark:bg-emerald-500/15" : "border-border hover:bg-muted/50", className)}><span className="text-[15px] font-semibold">{title}</span><span className="text-[13px] leading-snug text-muted-foreground">{desc}</span></button>;
}

function RangeField({ label, valueLabel, min, max, value, onChange, left, right, hint }: { label: string; valueLabel: string; min: number; max: number; value: number; onChange: (value: number) => void; left?: string; right?: string; hint?: string }) {
  return <div className="flex flex-col gap-3">
    <div className="flex flex-wrap items-baseline gap-2.5"><p className="text-sm font-semibold">{label}</p><span className="ms-auto rounded-full bg-emerald-100 px-3 py-1 text-sm font-bold text-[var(--color-forest)] dark:bg-emerald-500/20 dark:text-emerald-200">{valueLabel}</span></div>
    <input type="range" min={min} max={max} step={5} value={value} aria-label={label} onChange={(event) => onChange(Number(event.target.value))} className="h-7 w-full cursor-pointer accent-[var(--color-forest)]" />
    {(left || right) && <div className="flex justify-between gap-3 text-xs text-muted-foreground"><span>{left}</span><span className="text-end">{right}</span></div>}
    {hint && <p className="text-[13px] text-muted-foreground">{hint}</p>}
  </div>;
}

function ChipInput({ label, placeholder, values, onChange, suggestions, hint, validate, type = "text", className }: { label: string; placeholder: string; values: string[]; onChange: (values: string[]) => void; suggestions?: string[]; hint?: string; validate?: (value: string) => boolean; type?: string; className?: string }) {
  const [text, setText] = useState("");
  const add = (raw: string) => {
    const value = raw.trim().replace(/,$/, "").trim();
    if (!value || (validate && !validate(value))) return;
    if (values.some((existing) => existing.toLowerCase() === value.toLowerCase())) { setText(""); return; }
    onChange([...values, value]); setText("");
  };
  const inputId = `chips-${label.replace(/\W+/g, "-").toLowerCase()}`;
  return <div className={cn("flex flex-col gap-2.5", className)}>
    <label htmlFor={inputId} className="text-sm font-semibold">{label}</label>
    <Input id={inputId} type={type} className="min-h-12 rounded-[14px]" placeholder={placeholder} value={text} onChange={(event) => setText(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === ",") { event.preventDefault(); add(text); } }} onBlur={() => add(text)} />
    {values.length > 0 && <div className="flex flex-wrap gap-2">{values.map((value) => <span key={value} className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-border bg-muted/40 ps-3.5 pe-1.5 text-[13px] font-medium">{value}<button type="button" aria-label={`Remove ${value}`} onClick={() => onChange(values.filter((item) => item !== value))} className="inline-flex size-7 items-center justify-center rounded-full hover:bg-muted"><X className="size-3.5" /></button></span>)}</div>}
    {suggestions && values.length === 0 && <div className="flex flex-wrap gap-2">{suggestions.map((value) => <button key={value} type="button" onClick={() => add(value)} className="inline-flex min-h-9 items-center rounded-full border border-border bg-muted/40 px-3.5 text-[13px] font-medium hover:bg-muted">{value}</button>)}</div>}
    {hint && <p className="text-[13px] text-muted-foreground">{hint}</p>}
  </div>;
}

export function CompanyAiSettingsWorkspace({ apiBase = "/api/company-ai", readOnly = false }: { apiBase?: string; readOnly?: boolean }) {
  const { t } = useI18n();
  const fileInput = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<Behavior | null>(null);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [readiness, setReadiness] = useState<Readiness | null>(null);
  const [companyInfo, setCompanyInfo] = useState<{ name: string; logoUrl: string | null } | null>(null);
  const [viewerInfo, setViewerInfo] = useState<{ id: string; name: string; avatarStyle: AvatarStyleId } | null>(null);
  const [documents, setDocuments] = useState<KnowledgeDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [testOpen, setTestOpen] = useState(false);
  const [faqId, setFaqId] = useState<string | undefined>();
  const [faqQuestion, setFaqQuestion] = useState("");
  const [faqAnswer, setFaqAnswer] = useState("");
  const [reindex, setReindex] = useState<ReindexState | null>(null);
  const [latency, setLatency] = useState<LatencySummary | null>(null);
  const [selectedProfile, setSelectedProfile] = useState("");
  const [replacingDocumentId, setReplacingDocumentId] = useState<string | null>(null);
  const [clock, setClock] = useState(0);
  const [uploads, setUploads] = useState<UploadItem[]>([]);
  const [rowBusy, setRowBusy] = useState<Record<string, RowBusy>>({});
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const pendingFiles = useRef(new Map<string, File>());
  const prevStatuses = useRef<Map<string, string>>(new Map());
  const savedBehavior = useMemo(() => asBehavior(settings?.behavior), [settings?.behavior]);
  const behavior = draft ?? savedBehavior;
  const lengthIndex = nearestLength(behavior.maxReplyChars);
  const dirtyCount = draft ? (Object.keys(draft) as Array<keyof Behavior>).filter((key) => JSON.stringify(draft[key]) !== JSON.stringify(savedBehavior[key])).length : 0;

  const refresh = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const [settingsData, docs, reindexData, latencyData] = await Promise.all([
        api<{ settings: Settings; readiness: Readiness; company?: { name: string; logoUrl: string | null }; viewer?: { id: string; name: string; avatarStyle: AvatarStyleId } }>("settings", undefined, apiBase),
        api<KnowledgeDocument[]>("knowledge", undefined, apiBase),
        api<ReindexState>("knowledge/reindex", undefined, apiBase),
        api<LatencySummary>("latency", undefined, apiBase),
      ]);
      setSettings(settingsData.settings);
      setReadiness(settingsData.readiness);
      if (settingsData.company) setCompanyInfo(settingsData.company);
      if (settingsData.viewer) setViewerInfo(settingsData.viewer);
      setDocuments(docs);
      setReindex(reindexData);
      setLatency(latencyData);
      setSelectedProfile(`${reindexData.profile.provider}:${reindexData.profile.model}`);
    } catch (error) {
      if (!quiet) toast.error(error instanceof Error ? error.message : t("ai.error"));
    } finally { if (!quiet) setLoading(false); }
  }, [apiBase, t]);

  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => {
    if (reindex?.job?.status !== "processing") return;
    const timer = window.setInterval(() => setClock(Date.now()), 5000);
    return () => window.clearInterval(timer);
  }, [reindex?.job?.status]);
  const refreshKnowledge = useCallback(async () => {
    try {
      const [docs, reindexData] = await Promise.all([api<KnowledgeDocument[]>("knowledge", undefined, apiBase), api<ReindexState>("knowledge/reindex", undefined, apiBase)]);
      setDocuments(docs); setReindex(reindexData);
    } catch { /* silent: next tick retries */ }
  }, [apiBase]);
  useEffect(() => {
    // Light poll (2 calls, not 4) so progress feels live while anything is still being read.
    if (!documents.some((doc) => doc.revisions.some((revision) => revision.status === "processing")) && reindex?.job?.status !== "processing") return;
    const timer = window.setInterval(() => void refreshKnowledge(), 4000);
    return () => window.clearInterval(timer);
  }, [documents, reindex?.job?.status, refreshKnowledge]);
  useEffect(() => {
    // Tell the user when a file finishes (or fails) reading, since that is the moment it becomes usable.
    const next = new Map<string, string>();
    for (const doc of documents) {
      const staged = doc.revisions.find((revision) => revision.status === "processing" || revision.status === "failed");
      const state = staged?.status ?? (doc.activeRevisionId ? "ready" : "none");
      next.set(doc.id, state);
      const before = prevStatuses.current.get(doc.id);
      if (before === "processing" && state === "ready") toast.success(`"${doc.title}" is ready. The assistant can use it now.`);
      if (before === "processing" && state === "failed") toast.error(`Couldn't finish reading "${doc.title}". Use Resume reading to try again.`);
    }
    prevStatuses.current = next;
  }, [documents]);

  const saveSettings = async (next: Partial<Settings>) => {
    if (!settings) return;
    setWorking(true);
    try {
      const result = await api<{ settings: Settings; readiness: Readiness }>("settings", { autoReplyEnabled: next.autoReplyEnabled ?? settings.autoReplyEnabled, behavior: next.behavior ?? settings.behavior, embeddingProvider: next.embeddingProvider, embeddingModel: next.embeddingModel }, apiBase);
      setSettings(result.settings); setReadiness(result.readiness); if (next.behavior) setDraft(null); toast.success(t("ai.saved"));
    } catch (error) { toast.error(error instanceof Error ? error.message : t("ai.error")); }
    finally { setWorking(false); }
  };

  const patchUpload = (id: string, patch: Partial<UploadItem>) => setUploads((list) => list.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  const runUpload = async (item: UploadItem, file: File) => {
    patchUpload(item.id, { phase: "preparing", error: undefined });
    if (item.replacingId) setRowBusy((m) => ({ ...m, [item.replacingId!]: "replacing" }));
    try {
      const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
      const mimeType = file.type || ({ pdf: "application/pdf", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", md: "text/markdown", txt: "text/plain" } as Record<string, string>)[ext] || "application/octet-stream";
      const upload = await api<{ documentId: string; revisionId: string; path: string; token: string }>("knowledge/upload/begin", { filename: file.name, title: file.name.replace(/\.[^.]+$/, ""), documentId: item.replacingId, mimeType, size: file.size }, apiBase);
      patchUpload(item.id, { phase: "uploading" });
      const result = await getStorageClient().storage.from(BUCKET).uploadToSignedUrl(upload.path, upload.token, file, { contentType: file.type || "application/octet-stream", upsert: false });
      if (result.error) throw result.error;
      patchUpload(item.id, { phase: "finalizing" });
      await api("knowledge/upload/complete", { documentId: upload.documentId, revisionId: upload.revisionId }, apiBase);
      await refreshKnowledge();
      pendingFiles.current.delete(item.id);
      setUploads((list) => list.filter((entry) => entry.id !== item.id));
      toast.success(item.replacingId ? `Replacing "${item.name}". Reading the new version now.` : `"${item.name}" uploaded. Reading it now.`);
    } catch (error) {
      patchUpload(item.id, { phase: "error", error: error instanceof Error ? error.message : t("ai.error") });
    } finally {
      if (item.replacingId) setRowBusy((m) => Object.fromEntries(Object.entries(m).filter(([k]) => k !== item.replacingId!)));
    }
  };
  const uploadFiles = async (files: File[], replacingId?: string) => {
    const queue: Array<[UploadItem, File]> = [];
    for (const file of replacingId ? files.slice(0, 1) : files) {
      const problem = validateUploadFile(file);
      const item: UploadItem = { id: crypto.randomUUID(), name: file.name, size: file.size, phase: problem ? "error" : "preparing", error: problem ?? undefined, replacingId, retryable: !problem };
      setUploads((list) => [...list, item]);
      if (!problem) { pendingFiles.current.set(item.id, file); queue.push([item, file]); }
    }
    for (const [item, file] of queue) await runUpload(item, file);
  };
  const retryUpload = (item: UploadItem) => { const file = pendingFiles.current.get(item.id); if (file) void runUpload(item, file); };
  const dismissUpload = (id: string) => { pendingFiles.current.delete(id); setUploads((list) => list.filter((item) => item.id !== id)); };
  const uploadBusy = uploads.some((item) => item.phase !== "error");
  const pickFiles = (replaceId: string | null) => { setReplacingDocumentId(replaceId); fileInput.current?.click(); };

  const saveFaq = async () => {
    if (!faqQuestion.trim() || !faqAnswer.trim()) return;
    setWorking(true);
    try { await api("knowledge/faq", { id: faqId, question: faqQuestion, answer: faqAnswer }, apiBase); setFaqId(undefined); setFaqQuestion(""); setFaqAnswer(""); toast.success(t("ai.indexingStarted")); await refresh(true); }
    catch (error) { toast.error(error instanceof Error ? error.message : t("ai.error")); }
    finally { setWorking(false); }
  };

  const removeDoc = async (id: string) => {
    const previous = documents;
    setConfirmRemoveId(null);
    setRowBusy((m) => ({ ...m, [id]: "removing" }));
    try {
      await api("knowledge/remove", { documentId: id }, apiBase);
      setDocuments((docs) => docs.filter((doc) => doc.id !== id));
      toast.success(t("ai.removed"));
      void refresh(true);
    } catch (error) { setDocuments(previous); toast.error(error instanceof Error ? error.message : t("ai.error")); }
    finally { setRowBusy((m) => Object.fromEntries(Object.entries(m).filter(([k]) => k !== id))); }
  };

  const retry = async (doc: KnowledgeDocument, revisionId: string) => {
    setRowBusy((m) => ({ ...m, [doc.id]: "retrying" }));
    try { await api("knowledge/upload/retry", { documentId: doc.id, revisionId }, apiBase); toast.success(t("ai.indexingStarted")); await refreshKnowledge(); }
    catch (error) { toast.error(error instanceof Error ? error.message : t("ai.error")); }
    finally { setRowBusy((m) => Object.fromEntries(Object.entries(m).filter(([k]) => k !== doc.id))); }
  };

  const startReindex = async (action: "begin" | "retry") => {
    if (action === "begin") {
      const [provider, ...modelParts] = selectedProfile.split(":");
      const model = modelParts.join(":");
      if (!provider || !model) return;
    }
    setWorking(true);
    try {
      const selected = selectedProfile.split(":");
      const result = await api("knowledge/reindex", action === "begin"
        ? { action, provider: selected.shift(), model: selected.join(":") }
        : { action, jobId: reindex?.job?.id }, apiBase);
      await refresh(true);
      toast.success(t("ai.reindexStarted"));
      return result;
    } catch (error) { toast.error(error instanceof Error ? error.message : t("ai.error")); }
    finally { setWorking(false); }
  };

  const setBehaviorField = (key: keyof Behavior, value: Behavior[keyof Behavior]) => {
    if (!settings) return;
    setDraft({ ...behavior, [key]: value });
  };

  const statusLabel = (doc: KnowledgeDocument) => {
    const active = doc.revisions.find((revision) => revision.id === doc.activeRevisionId);
    const staged = doc.revisions.find((revision) => revision.status === "processing" || revision.status === "failed");
    return staged?.status === "failed" ? t("ai.failed") : staged?.status === "processing" ? t("ai.indexing") : active ? t("ai.ready") : t("ai.notIndexed");
  };

  const files = useMemo(() => documents.filter((doc) => doc.sourceKind === "file"), [documents]);
  const faqs = useMemo(() => documents.filter((doc) => doc.sourceKind === "faq"), [documents]);
  const jobBusy = reindex?.job?.status === "processing";
  const needsAttention = files.some((doc) => doc.revisions.some((revision) => revision.status === "processing" || revision.status === "failed"));
  const checks: Array<[string, boolean]> = [
    ["WhatsApp connected", readiness?.ownAccountReady === true],
    ["Webhook verified", readiness?.webhookVerified === true],
    ["AI writer ready", readiness?.replyProviderConfigured === true],
    ["File search ready", readiness?.embeddingProfileConfigured === true],
    ["Payment image reader", readiness?.visionProviderConfigured === true],
    ["Voice note reader", readiness?.voiceProviderConfigured === true],
  ];
  const passed = checks.filter(([, ok]) => ok).length;
  const autoOn = settings?.autoReplyEnabled === true;
  const setupReady = Boolean(readiness?.replyProviderConfigured && readiness?.embeddingProfileConfigured);
  const hasUnsavedDraft = dirtyCount > 0 && !readOnly;
  const testChat = useAiTestChat({ apiBase, behavior, hasUnsavedDraft });
  const chatSuggestions = useMemo(
    () => buildTestChatSuggestions({ faqs, hasFiles: files.length > 0, behavior }),
    [faqs, files.length, behavior],
  );
  const toneLabel = TONES.find((item) => item.id === behavior.tone)?.label ?? "Friendly";
  const stageDefs = [["ai.timing.preflight", "preflight"], ["ai.timing.mediaExtraction", "mediaExtraction"], ["ai.timing.embedding", "embedding"], ["ai.timing.retrieval", "retrieval"], ["ai.timing.generation", "generation"], ["ai.timing.sourceRecheck", "sourceRecheck"], ["ai.timing.sendReservation", "sendReservation"], ["ai.timing.metaSend", "metaSend"]] as const;
  const stageRows = latency?.sampleCount ? stageDefs.map(([label, key]) => ({ label: t(label), key, value: latency.stages[key].p50 })).filter((row) => row.value != null && row.value > 0) : [];
  const stageMax = Math.max(1, ...stageRows.map((row) => row.value ?? 0));
  const slowest = stageRows.reduce<(typeof stageRows)[number] | null>((best, row) => (!best || (row.value ?? 0) > (best.value ?? 0) ? row : best), null);
  const sections = [
    { id: "sec-knowledge", label: "What it knows", ok: !needsAttention },
    { id: "sec-talk", label: "How it talks", ok: true },
    { id: "sec-safety", label: "Safety and handoff", ok: true },
    { id: "sec-extras", label: "Smart extras", ok: true },
    { id: "sec-health", label: "Health and advanced", ok: passed === checks.length || readiness?.canEnable === true },
  ];
  const openTestChat = () => { setTestOpen(true); };
  const navigateToHealth = useCallback(() => {
    setTestOpen(false);
    window.setTimeout(() => {
      document.getElementById("sec-health")?.scrollIntoView({ behavior: "smooth" });
    }, 220);
  }, []);
  const hasSettings = Boolean(settings);
  const setMobileHeaderActions = useSetMobileHeaderActions();
  useEffect(() => {
    if (!setMobileHeaderActions || !hasSettings) return;
    setMobileHeaderActions(
      <Button variant="outline" aria-label={t("ai.testChat")} title={t("ai.testChat")} className="invoice-button !size-10 !px-0 !rounded-xl shrink-0" onClick={() => setTestOpen(true)}><MessageCircle className="size-4" /></Button>,
    );
    return () => setMobileHeaderActions(null);
  }, [hasSettings, setMobileHeaderActions, t]);
  const confidencePct = Math.round(behavior.confidenceThreshold * 100);
  const coveragePct = Math.min(60, Math.max(20, Math.round(behavior.retrievalCoverageThreshold * 100)));
  const coverageWord = coveragePct < 30 ? "Loose" : coveragePct < 45 ? "Balanced" : "Strict";
  const payPct = Math.round(behavior.paymentReceiptAutoConfidence * 100);
  const toggleRow = (title: string, desc: string, checked: boolean, onChange: (value: boolean) => void) => (
    <div className="flex items-center gap-4 rounded-[20px] border border-border px-5 py-4">
      <div className="min-w-0 flex-1"><p className="text-sm font-semibold">{title}</p><p className="mt-0.5 text-[13px] leading-snug text-muted-foreground">{desc}</p></div>
      <Toggle checked={checked} label={title} onChange={onChange} />
    </div>
  );

  const testChatButton = <Button variant="outline" className="min-h-11 rounded-full px-5 text-[15px] font-semibold lg:hidden" onClick={openTestChat}><MessageCircle className="me-2 size-[18px]" />{t("ai.testChat")}</Button>;

  // Until the first load finishes there is no real status to show. Render a skeleton instead of
  // falling through to the "Paused" state (autoOn is false while settings is still null).
  if (!settings) {
    if (loading) return <CompanyAiSettingsSkeleton label={t("common.loadingWorkspace")} />;
    return <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-6 pb-28">
      <AppHeaderSlot>{testChatButton}</AppHeaderSlot>
      <div className={cn(card, "items-start")}>
        <p className="text-sm text-muted-foreground">{t("ai.error")}</p>
        <Button variant="outline" className="min-h-11 rounded-full px-5 text-sm font-semibold" onClick={() => void refresh()}>Try again</Button>
      </div>
    </div>;
  }

  return <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-6 pb-28 [zoom:0.9]">
    <AppHeaderSlot>
      {testChatButton}
    </AppHeaderSlot>

    <fieldset disabled={readOnly} className="contents">
      <section className={cn("flex flex-wrap items-center gap-7 rounded-[28px] px-6 py-7 text-white sm:px-8", autoOn ? "bg-[var(--color-forest)]" : "bg-neutral-700")}>
        <div className="flex min-w-0 flex-1 basis-96 flex-col gap-3.5">
          <div className="flex items-center gap-2.5"><span className={cn("size-2.5 rounded-full", autoOn ? "bg-[#C9F27A] shadow-[0_0_0_5px_rgba(201,242,122,0.28)]" : "bg-neutral-300 shadow-[0_0_0_5px_rgba(212,212,212,0.25)]")} /><span className="text-[13px] font-semibold uppercase tracking-wider">{autoOn ? "Live on WhatsApp" : "Paused"}</span></div>
          <h2 className="text-[28px] font-bold leading-tight tracking-tight">{autoOn ? "Your assistant is answering customers." : "Your assistant is paused."}</h2>
          <p className="max-w-xl text-[15px] leading-relaxed text-white/85">{autoOn ? null : readiness && !readiness.canEnable && readiness.reasons[0] ? t(`ai.readiness.${readiness.reasons[0]}`) : "Customers reach your team directly. Nothing is auto-answered."}</p>
          <div className="mt-1 flex items-center gap-3">
            <button type="button" role="switch" aria-checked={autoOn} aria-label="Auto-replies on WhatsApp" disabled={working || !readiness?.canEnable} onClick={() => void saveSettings({ autoReplyEnabled: !autoOn })} className={cn("relative h-8 w-14 shrink-0 rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-50", autoOn ? "bg-[#C9F27A]" : "bg-white/40")}><span className={cn("absolute top-1 size-6 rounded-full bg-white shadow-sm transition-all", autoOn ? "start-[29px]" : "start-1")} /></button>
            <span className="text-[15px] font-semibold">{autoOn ? "Auto-replies on" : "Auto-replies off"}</span>
          </div>
        </div>
        <div className="flex min-w-0 flex-1 basis-[420px] flex-wrap gap-3">
          <div className="flex min-w-28 flex-1 flex-col gap-1.5 rounded-[20px] bg-white/12 px-[18px] py-4"><span className="text-[13px] text-white/85">Typical reply</span><span className="text-[28px] font-bold tracking-tight tabular-nums">{latency?.sampleCount ? formatAiLatency(latency.overall.p50) : "—"}</span><span className="text-xs text-white/85">Last {latency?.sampleLimit ?? 100} replies</span></div>
          <div className="flex min-w-28 flex-1 flex-col gap-1.5 rounded-[20px] bg-white/12 px-[18px] py-4"><span className="text-[13px] text-white/85">Knowledge</span><span className="text-[28px] font-bold tracking-tight">{files.length} {files.length === 1 ? "file" : "files"}</span><span className={cn("text-xs font-semibold", needsAttention ? "text-[#FFD98A]" : "text-[#C9F27A]")}>{needsAttention ? "Needs attention" : files.length ? "Ready" : "Add a file"}</span></div>
          <div className="flex min-w-28 flex-1 flex-col gap-1.5 rounded-[20px] bg-white/12 px-[18px] py-4"><span className="text-[13px] text-white/85">Setup checks</span><span className="text-[28px] font-bold tracking-tight tabular-nums">{passed} / {checks.length}</span><span className={cn("text-xs font-semibold", passed === checks.length ? "text-[#C9F27A]" : "text-[#FFD98A]")}>{passed === checks.length ? "All passed" : "Needs setup"}</span></div>
        </div>
      </section>
    </fieldset>

    <nav aria-label={t("ai.tabs")} className="-mx-1 flex gap-2.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
      {sections.map((section) => <a key={section.id} href={`#${section.id}`} className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border border-border bg-card px-4 text-[13px] font-medium text-foreground no-underline hover:bg-muted"><span className={cn("size-2 rounded-full", section.ok ? "bg-emerald-600" : "bg-amber-600")} />{section.label}</a>)}
      <button type="button" onClick={openTestChat} className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border border-[var(--color-forest)]/30 bg-emerald-50/75 px-4 text-[13px] font-semibold text-[var(--color-forest)] hover:bg-emerald-100/75 dark:bg-emerald-500/15 dark:text-emerald-200 lg:hidden"><MessageCircle className="size-4" aria-hidden="true" />{t("ai.testChat")}</button>
    </nav>

    <div className="flex flex-col items-start gap-6 lg:flex-row">
      <fieldset disabled={readOnly} className="contents">
      <div className="flex min-w-0 w-full flex-1 flex-col gap-6">

        <section id="sec-knowledge" className={card}>
          <SectionHead icon={BookOpen} title="What it knows" />
          <div
            onDragOver={(event) => { event.preventDefault(); if (!dragOver) setDragOver(true); }}
            onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragOver(false); }}
            onDrop={(event) => { event.preventDefault(); setDragOver(false); const dropped = Array.from(event.dataTransfer.files ?? []); if (dropped.length) void uploadFiles(dropped); }}
            className={cn("flex flex-wrap items-center gap-4 rounded-[20px] border-2 border-dashed px-5 py-[18px] transition-colors", dragOver ? "border-[var(--color-forest)] bg-emerald-50 dark:bg-emerald-500/10" : "border-border")}
          >
            <span className={cn("grid size-12 shrink-0 place-items-center rounded-2xl transition-colors", dragOver ? "bg-[var(--color-forest)] text-white" : "bg-muted")}>{uploadBusy ? <Loader2 className="size-[22px] animate-spin" /> : <Upload className="size-[22px]" />}</span>
            <div className="min-w-0 flex-1 basis-48"><p className="text-sm font-semibold">{dragOver ? "Drop to upload" : "Drop files here"}</p><p className="text-[13px] text-muted-foreground">PDF, Word, Markdown or text. Up to 25 MB each. You can add several at once.</p></div>
            <Button disabled={uploadBusy} className="min-h-12 rounded-full px-6 text-[15px] font-semibold" onClick={() => pickFiles(null)}>{uploadBusy ? <><Loader2 className="me-2 size-4 animate-spin" />Uploading…</> : t("ai.upload")}</Button>
            <input ref={fileInput} hidden multiple type="file" accept=".pdf,.docx,.md,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/markdown,text/plain" onChange={(event) => { const picked = Array.from(event.target.files ?? []); const target = replacingDocumentId ?? undefined; setReplacingDocumentId(null); event.target.value = ""; if (picked.length) void uploadFiles(picked, target); }} />
          </div>

          {uploads.map((item) => {
            const isError = item.phase === "error";
            return <div key={item.id} role="status" aria-live="polite" className={cn("flex flex-wrap items-center gap-3.5 rounded-[20px] border px-[18px] py-3.5", isError ? "border-destructive/40 bg-destructive/5" : "border-border bg-muted/40")}>
              <span className={cn("grid size-11 shrink-0 place-items-center rounded-[14px] border bg-card", isError ? "border-destructive/40 text-destructive" : "border-border")}>{isError ? <CircleAlert className="size-5" /> : <FileUp className="size-5" />}</span>
              <div className="min-w-0 flex-1 basis-56">
                <p className="break-words text-[15px] font-semibold">{item.name} <span className="text-[13px] font-normal text-muted-foreground">· {formatBytes(item.size)}{item.replacingId ? " · replacing existing file" : ""}</span></p>
                {isError ? <p className="mt-0.5 text-[13px] text-destructive">{item.error}</p> : <p className="mt-0.5 flex items-center gap-1.5 text-[13px] text-muted-foreground"><Loader2 className="size-3.5 animate-spin" />{UPLOAD_PHASE_LABEL[item.phase as Exclude<UploadPhase, "error">]}</p>}
                {!isError && <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-border"><div className="h-full w-1/3 animate-pulse rounded-full bg-[var(--color-forest)]" style={{ marginInlineStart: item.phase === "preparing" ? "0%" : item.phase === "uploading" ? "33%" : "66%", transition: "margin 400ms ease" }} /></div>}
              </div>
              {isError && <div className="flex items-center gap-2">
                {item.retryable && <Button variant="outline" className="min-h-11 rounded-full px-[18px] text-sm font-semibold" onClick={() => retryUpload(item)}><RotateCcw className="me-2 size-4" />Try again</Button>}
                <button type="button" aria-label="Dismiss" title="Dismiss" onClick={() => dismissUpload(item.id)} className="inline-flex size-11 items-center justify-center rounded-[14px] border border-border bg-card hover:bg-muted"><X className="size-[18px]" /></button>
              </div>}
            </div>;
          })}

          {loading ? <div className="flex flex-col gap-3" aria-busy="true" aria-label="Loading files">{[0, 1].map((i) => <div key={i} className="flex items-center gap-3.5 rounded-[20px] border border-border bg-muted/40 px-[18px] py-4"><Skeleton className="size-11 rounded-[14px]" /><div className="flex flex-1 flex-col gap-2"><Skeleton className="h-4 w-1/2" /><Skeleton className="h-5 w-24 rounded-full" /></div><Skeleton className="size-11 rounded-[14px]" /><Skeleton className="size-11 rounded-[14px]" /></div>)}</div>
          : files.length === 0 && uploads.length === 0 ? <div className="flex flex-col items-center gap-1 rounded-[20px] border border-border bg-muted/40 px-5 py-8 text-center"><FileText className="mb-1 size-6 text-muted-foreground" /><p className="text-sm font-semibold">No files yet</p><p className="text-[13px] text-muted-foreground">Upload a price list, policy or catalogue and the assistant will answer from it.</p></div>
          : files.map((doc) => {
            const active = doc.revisions.find((revision) => revision.id === doc.activeRevisionId);
            const staged = doc.revisions.find((revision) => revision.status === "processing" || revision.status === "failed");
            const pct = staged ? Math.min(100, Math.round(((staged.indexedCount ?? 0) / Math.max(1, staged.chunkCount || 0)) * 100)) : 100;
            const failed = staged?.status === "failed";
            const busy = rowBusy[doc.id];
            const confirming = confirmRemoveId === doc.id;
            const lockReason = jobBusy ? "Unavailable while files are being re-read with a new search model." : undefined;
            const busyLabel = busy === "removing" ? "Removing…" : busy === "replacing" ? "Replacing…" : busy === "retrying" ? "Resuming…" : null;
            return <div key={doc.id} aria-busy={Boolean(busy)} className={cn("flex flex-col gap-3.5 rounded-[20px] border border-border bg-muted/40 px-[18px] py-4 transition-opacity", busy === "removing" && "pointer-events-none opacity-50")}>
              <div className="flex flex-wrap items-center gap-3.5">
                <span className="grid size-11 shrink-0 place-items-center rounded-[14px] border border-border bg-card"><FileText className="size-5" /></span>
                <div className="min-w-0 flex-1 basis-56"><p className="break-words text-[15px] font-semibold">{doc.title}</p><span className={cn("mt-1 inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold", staged ? "bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-200" : "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200")}>{busyLabel ? <><Loader2 className="size-3 animate-spin" />{busyLabel}</> : staged ? (failed ? `${t("ai.failed")} at ${pct}%` : <><Loader2 className="size-3 animate-spin" />{`Reading ${pct}%`}</>) : `${t("ai.ready")}${active ? ` · ${active.chunkCount} ${t("ai.chunks")}` : ""}`}</span></div>
                {!confirming && <div className="flex flex-wrap items-center gap-2">
                  {staged && failed && <Button disabled={Boolean(busy)} className="min-h-11 rounded-full px-[18px] text-sm font-semibold" onClick={() => void retry(doc, staged.id)}>{busy === "retrying" ? <Loader2 className="me-2 size-4 animate-spin" /> : <RotateCcw className="me-2 size-4" />}Resume reading</Button>}
                  {staged && !failed && clock > 0 && <span className="text-xs text-muted-foreground">Usually takes under a minute</span>}
                  {active && <a aria-label={`${t("ai.download")} ${doc.title}`} title={t("ai.download")} className={cn("inline-flex size-11 items-center justify-center rounded-[14px] border border-border bg-card hover:bg-muted", busy && "pointer-events-none opacity-50")} href={`${apiBase}/knowledge/${doc.id}/download`}><Download className="size-[18px]" /></a>}
                  <button type="button" aria-label={`Replace ${doc.title} with a new version`} title={lockReason ?? "Replace with a new version"} disabled={Boolean(busy) || jobBusy || uploadBusy} onClick={() => pickFiles(doc.id)} className="inline-flex min-h-11 items-center gap-2 rounded-[14px] border border-border bg-card px-3.5 text-sm font-semibold hover:bg-muted disabled:opacity-50">{busy === "replacing" ? <Loader2 className="size-[18px] animate-spin" /> : <FileUp className="size-[18px]" />}<span className="hidden sm:inline">Replace</span></button>
                  <button type="button" aria-label={`${t("ai.remove")} ${doc.title}`} title={lockReason ?? t("ai.remove")} disabled={Boolean(busy) || jobBusy} onClick={() => setConfirmRemoveId(doc.id)} className="inline-flex size-11 items-center justify-center rounded-[14px] border border-border bg-card text-destructive hover:bg-muted disabled:opacity-50">{busy === "removing" ? <Loader2 className="size-[18px] animate-spin" /> : <Trash2 className="size-[18px]" />}</button>
                </div>}
              </div>
              {confirming && <div role="alertdialog" aria-label="Confirm removal" className="flex flex-wrap items-center gap-3 rounded-[14px] border border-destructive/30 bg-destructive/5 px-3.5 py-3">
                <p className="min-w-0 flex-1 basis-56 text-[13px]"><span className="font-semibold">Remove this file?</span> The assistant will stop using it straight away. This can&apos;t be undone.</p>
                <Button variant="ghost" className="min-h-10 rounded-full" onClick={() => setConfirmRemoveId(null)}>Keep file</Button>
                <Button className="min-h-10 rounded-full bg-destructive px-5 text-white hover:bg-destructive/90" onClick={() => void removeDoc(doc.id)}><Trash2 className="me-2 size-4" />Remove</Button>
              </div>}
              {staged && <>
                <div className="h-2 overflow-hidden rounded-full bg-border"><div className={cn("h-full rounded-full transition-[width] duration-500", failed ? "bg-destructive" : "bg-amber-600", !failed && pct === 0 && "animate-pulse")} style={{ width: `${Math.max(4, pct)}%` }} /></div>
                <p className="text-[13px] text-muted-foreground">{staged.error ?? (failed ? "Reading was interrupted. Resume to finish. Until then the assistant can't use this file." : "Reading the file. The assistant will start using it as soon as this finishes. You can leave this page.")}</p>
              </>}
            </div>;
          })}

          <div className="h-px bg-border/70" />
          <div className="flex flex-wrap gap-7">
            <div className="flex min-w-0 flex-1 basis-80 flex-col gap-3">
              <div><h3 className="text-[17px] font-semibold">{faqId ? t("ai.editFaq") : "Quick answers"}</h3><p className="mt-0.5 text-sm text-muted-foreground">Short Q&amp;As it trusts first.</p></div>
              <label className="flex flex-col gap-1.5 text-sm font-semibold">{t("ai.question")}<Input className="min-h-12 rounded-[14px] font-normal" placeholder="What are your office timings?" value={faqQuestion} onChange={(event) => setFaqQuestion(event.target.value)} maxLength={1000} /></label>
              <label className="flex flex-col gap-1.5 text-sm font-semibold">{t("ai.answer")}<Textarea className="min-h-24 rounded-[14px] font-normal" placeholder="Monday to Saturday, 9 am to 6 pm." value={faqAnswer} onChange={(event) => setFaqAnswer(event.target.value)} maxLength={5000} /></label>
              <div className="flex gap-2"><Button disabled={working || !faqQuestion.trim() || !faqAnswer.trim()} onClick={() => void saveFaq()} className="min-h-11 rounded-full px-6 text-sm font-semibold">{working && <Loader2 className="me-2 size-4 animate-spin" />}{faqId ? t("ai.updateFaq") : "Add answer"}</Button>{faqId && <Button variant="ghost" className="min-h-11 rounded-full" onClick={() => { setFaqId(undefined); setFaqQuestion(""); setFaqAnswer(""); }}>{t("ai.cancel")}</Button>}</div>
            </div>
            <div className="flex min-w-0 flex-1 basis-80 flex-col gap-3">
              <div><h3 className="text-[17px] font-semibold">Saved</h3><p className="mt-0.5 text-sm text-muted-foreground">{faqs.length} quick {faqs.length === 1 ? "answer" : "answers"}</p></div>
              {faqs.length === 0 ? <div className="flex min-h-48 flex-1 flex-col items-center justify-center gap-3 rounded-[20px] border border-border bg-muted/40 p-6 text-center"><p className="text-sm font-semibold">Start with what customers ask most</p><div className="flex flex-wrap justify-center gap-2">{["Office timings", "Payment methods", "Delivery time"].map((topic) => <button key={topic} type="button" onClick={() => setFaqQuestion(topic)} className="inline-flex min-h-9 items-center rounded-full border border-border bg-card px-3.5 text-[13px] font-medium hover:bg-muted">{topic}</button>)}</div></div> : faqs.map((doc) => {
                const active = doc.revisions.find((revision) => revision.id === doc.activeRevisionId);
                const staged = doc.revisions.find((revision) => revision.status === "processing" || revision.status === "failed");
                const answer = active?.extractedText?.split("\nAnswer: ")[1] ?? "";
                return <div key={doc.id} className="rounded-[18px] border border-border p-3.5"><div className="flex items-start justify-between gap-2"><div className="min-w-0"><p className="text-sm font-semibold">{doc.title}</p><p className="mt-1 line-clamp-2 whitespace-pre-wrap text-[13px] text-muted-foreground">{answer}</p><p className="mt-1 text-xs text-muted-foreground">{statusLabel(doc)}{staged?.status === "processing" ? ` · ${staged.indexedCount}/${staged.chunkCount || "…"}` : ""}</p>{staged?.error && <p className="mt-1 text-xs text-destructive">{staged.error}</p>}</div><div className="flex shrink-0"><Button variant="ghost" size="icon" aria-label={t("ai.editFaq")} onClick={() => { setFaqId(doc.id); setFaqQuestion(doc.title); setFaqAnswer(answer); }}><BrainCircuit className="size-4" /></Button>{staged?.status === "failed" && <Button variant="ghost" size="icon" aria-label={t("ai.retry")} disabled={Boolean(rowBusy[doc.id])} onClick={() => void retry(doc, staged.id)}>{rowBusy[doc.id] === "retrying" ? <Loader2 className="size-4 animate-spin" /> : <RotateCcw className="size-4" />}</Button>}<Button variant="ghost" size="icon" aria-label={t("ai.remove")} disabled={Boolean(rowBusy[doc.id])} onClick={() => setConfirmRemoveId(confirmRemoveId === doc.id ? null : doc.id)}>{rowBusy[doc.id] === "removing" ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}</Button></div></div>{confirmRemoveId === doc.id && <div role="alertdialog" className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-border pt-3"><span className="me-auto text-[13px] font-semibold">Remove this answer?</span><Button variant="ghost" className="min-h-9 rounded-full" onClick={() => setConfirmRemoveId(null)}>Keep</Button><Button className="min-h-9 rounded-full bg-destructive text-white hover:bg-destructive/90" onClick={() => void removeDoc(doc.id)}>Remove</Button></div>}</div>;
              })}
            </div>
          </div>
        </section>

        <section id="sec-talk" className={card}>
          <SectionHead icon={MessageCircle} title="How it talks" />
          <div className="flex flex-col gap-2.5">
            <p className="text-sm font-semibold">Tone</p>
            <div className="flex flex-wrap gap-3">{TONES.map((tone) => <OptionCard key={tone.id} selected={behavior.tone === tone.id} onClick={() => setBehaviorField("tone", tone.id)} title={tone.label} desc={tone.desc} className="min-h-[84px] min-w-36 flex-1" />)}</div>
          </div>
          <div className="flex flex-wrap gap-7">
            <div className="flex min-w-0 flex-1 basis-72 flex-col gap-2.5">
              <p className="text-sm font-semibold">Reply length</p>
              <div className="flex gap-1.5 rounded-2xl bg-muted p-1.5">{LENGTHS.map((length, index) => <button key={length.label} type="button" aria-pressed={lengthIndex === index} onClick={() => setBehaviorField("maxReplyChars", length.chars)} className={cn("min-h-11 flex-1 rounded-xl text-sm font-semibold transition", lengthIndex === index ? "bg-card shadow-sm" : "hover:bg-card/50")}>{length.label}</button>)}</div>
              <p className="text-[13px] text-muted-foreground">{LENGTHS[lengthIndex].hint}</p>
            </div>
            <div className="flex min-w-0 flex-1 basis-72 flex-col gap-2.5">
              <p className="text-sm font-semibold">If the language is unclear, reply in</p>
              <div className="flex flex-wrap gap-2">{([["en", "English"], ["ur", "Roman Urdu"], ["ur-ar", "اردو"]] as const).map(([id, label]) => <button key={id} type="button" aria-pressed={behavior.defaultLanguage === id} onClick={() => setBehaviorField("defaultLanguage", id)} className={cn("min-h-11 rounded-full border-2 px-[18px] text-sm font-semibold", behavior.defaultLanguage === id ? "border-[var(--color-forest)] bg-emerald-50 dark:bg-emerald-500/15" : "border-border")}>{label}</button>)}</div>
              <p className="text-[13px] text-muted-foreground">It still mirrors the customer when it can tell.</p>
            </div>
          </div>
          <div className="flex flex-col gap-2.5">
            <label htmlFor="ai-instructions" className="text-sm font-semibold">House rules <span className="font-normal text-muted-foreground">(optional)</span></label>
            <Textarea id="ai-instructions" className="min-h-24 rounded-[14px]" placeholder="Greet customers by name. End every reply with: Anything else I can help with?" value={behavior.instructions} onChange={(event) => setBehaviorField("instructions", event.target.value)} maxLength={2000} />
            <div className="flex flex-wrap gap-2">{["Greet by name", "Never promise delivery dates", "Sign off as the team"].map((rule) => <button key={rule} type="button" onClick={() => setBehaviorField("instructions", behavior.instructions.includes(rule) ? behavior.instructions : `${behavior.instructions.trim()}${behavior.instructions.trim() ? "\n" : ""}${rule}.`)} className="inline-flex min-h-9 items-center rounded-full border border-border bg-muted/40 px-3.5 text-[13px] font-medium hover:bg-muted">{rule}</button>)}</div>
          </div>
        </section>

        <section id="sec-safety" className={card}>
          <SectionHead icon={ShieldCheck} title="Safety and handoff" />
          <RangeField label="How sure must it be before replying?" valueLabel={`${confidenceWord(confidencePct)} · ${confidencePct}%`} min={50} max={95} value={Math.min(95, Math.max(50, confidencePct))} onChange={(value) => setBehaviorField("confidenceThreshold", value / 100)} left="Replies more often" right="Asks a person more often" hint={`At ${confidencePct}% it replies only when it is at least ${Math.round(confidencePct / 10)} out of 10 sure. Otherwise a teammate is alerted.`} />
          <div className="h-px bg-border/70" />
          <div className="flex flex-wrap items-center gap-6">
            <div className="min-w-0 flex-1 basis-72"><p className="text-sm font-semibold">Hand the chat to a person after</p><p className="text-[13px] text-muted-foreground">Customer messages without a resolution.</p></div>
            <div className="flex items-center gap-1.5 rounded-2xl bg-muted p-1.5">
              <button type="button" aria-label="Fewer messages" onClick={() => setBehaviorField("longThreadMessageThreshold", Math.max(3, behavior.longThreadMessageThreshold - 1))} className="inline-flex size-11 items-center justify-center rounded-[14px] hover:bg-card"><Minus className="size-[18px]" /></button>
              <div className="min-w-[84px] text-center text-lg font-bold tabular-nums">{behavior.longThreadMessageThreshold} <span className="text-[13px] font-medium text-muted-foreground">msgs</span></div>
              <button type="button" aria-label="More messages" onClick={() => setBehaviorField("longThreadMessageThreshold", Math.min(40, behavior.longThreadMessageThreshold + 1))} className="inline-flex size-11 items-center justify-center rounded-[14px] hover:bg-card"><Plus className="size-[18px]" /></button>
            </div>
          </div>
          <div className="h-px bg-border/70" />
          {toggleRow("Never quote prices", "Price questions go to your team instead.", behavior.noPricing, (value) => setBehaviorField("noPricing", value))}
          <div className="flex flex-wrap gap-6">
            <ChipInput className="min-w-0 flex-1 basis-72" label="Never discuss" placeholder="Type a topic, press Enter" values={behavior.blockedTopics} onChange={(values) => setBehaviorField("blockedTopics", values.slice(0, 30))} suggestions={["Refunds", "Legal advice", "Discounts"]} />
            <ChipInput className="min-w-0 flex-1 basis-72" label="Who gets alerted?" placeholder="sales@example.com" type="email" values={behavior.notificationEmails} onChange={(values) => setBehaviorField("notificationEmails", values.slice(0, 30))} validate={(value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)} hint="They get an email the moment a chat needs a person." />
          </div>
        </section>

        <section id="sec-extras" className={card}>
          <SectionHead icon={Sparkles} title="Smart extras" />
          {toggleRow("Understand voice notes", "Turns voice messages into text. Urdu notes get Roman Urdu replies.", behavior.voiceTranscriptionEnabled, (value) => setBehaviorField("voiceTranscriptionEnabled", value))}
          {toggleRow("Help my team on handoffs", "Shows a chat summary, live balance and reply drafts.", behavior.handoffSuggestionsEnabled, (value) => setBehaviorField("handoffSuggestionsEnabled", value))}
          <div className="flex flex-col gap-3.5">
            <div><p className="text-sm font-semibold">When a customer sends a payment screenshot</p><p className="text-[13px] text-muted-foreground">It reads the amount and matches it to an open invoice.</p></div>
            <div className="flex flex-wrap gap-3">
              <OptionCard selected={behavior.paymentReceiptMode === "off"} onClick={() => setBehaviorField("paymentReceiptMode", "off")} title="Ignore them" desc="A teammate handles every screenshot." className="min-h-[92px] min-w-48 flex-1" />
              <OptionCard selected={behavior.paymentReceiptMode === "assist_confirm"} onClick={() => setBehaviorField("paymentReceiptMode", "assist_confirm")} title="Ask me first" desc="It spots the amount. You confirm in one tap." className="min-h-[92px] min-w-48 flex-1" />
              <OptionCard selected={behavior.paymentReceiptMode === "auto_record"} onClick={() => setBehaviorField("paymentReceiptMode", "auto_record")} title="Record when sure" desc="Records the payment itself with safety checks." className="min-h-[92px] min-w-48 flex-1" />
            </div>
            {behavior.paymentReceiptMode === "auto_record" && <div className="rounded-[18px] border border-border bg-muted/40 p-4"><RangeField label="Record on its own only if at least" valueLabel={`${payPct}% sure`} min={50} max={95} value={Math.min(95, Math.max(50, payPct))} onChange={(value) => setBehaviorField("paymentReceiptAutoConfidence", value / 100)} hint="Several open invoices, a bank mismatch or a duplicate always come to your Inbox for one-tap confirmation." /></div>}
          </div>
        </section>

        <section id="sec-health" className={card}>
          <SectionHead icon={Activity} title="Health and advanced" />
          <div className="flex flex-wrap gap-6">
            <div className="flex min-w-0 flex-1 basis-80 flex-col gap-3.5">
              <p className="text-sm font-semibold">Where the time goes</p>
              {stageRows.length ? <>
                <div className="flex flex-col gap-2.5">{stageRows.map((row) => <div key={row.key} className="flex items-center gap-3"><span className="w-40 shrink-0 text-[13px]">{row.label}</span><div className="h-2.5 flex-1 overflow-hidden rounded-full bg-muted"><div className={cn("h-full rounded-full", row.key === slowest?.key ? "bg-[var(--color-forest)]" : "bg-[var(--color-forest)]/45")} style={{ width: `${Math.round(((row.value ?? 0) / stageMax) * 100)}%` }} /></div><span className="w-16 shrink-0 text-end text-[13px] font-semibold tabular-nums">{formatAiLatency(row.value)}</span></div>)}</div>
                <p className="text-[13px] text-muted-foreground">Most replies take about {formatAiLatency(latency?.overall.p50)}. The slowest 1 in 20 take up to {formatAiLatency(latency?.overall.p95)}.{slowest ? ` ${slowest.label} is the longest step.` : ""}</p>
              </> : <p className="rounded-[14px] border border-dashed border-border px-3 py-4 text-sm text-muted-foreground">{t("ai.noLatencySamples")}</p>}
            </div>
            <div className="flex min-w-0 flex-1 basis-80 flex-col gap-3.5">
              <div className="flex items-center gap-2.5"><p className="text-sm font-semibold">Setup checks</p><span className={cn("rounded-full px-2.5 py-0.5 text-xs font-bold", passed === checks.length ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200" : "bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-200")}>{passed === checks.length ? "All passed" : `${passed} of ${checks.length}`}</span><button type="button" className="ms-auto min-h-11 text-[13px] font-semibold text-[var(--color-ink-solid)] underline-offset-2 hover:underline disabled:opacity-50" disabled={loading} onClick={() => void refresh()}>{t("ai.refreshChecks")}</button></div>
              <div className="flex flex-wrap gap-2">{checks.map(([label, ok]) => <div key={label} className="flex min-w-48 flex-1 items-center gap-2.5 rounded-[14px] border border-border px-3 py-2.5 text-[13px]"><span className={cn("grid size-[22px] shrink-0 place-items-center rounded-full", ok ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200" : "bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-200")}>{ok ? <Check className="size-3.5" /> : <CircleAlert className="size-3.5" />}</span>{label}</div>)}</div>
              {!readiness?.canEnable && <ul className="list-disc space-y-1 ps-5 text-[13px] text-muted-foreground">{readiness?.reasons.map((reason) => <li key={reason}>{t(`ai.readiness.${reason}`)}</li>)}</ul>}
            </div>
          </div>

          <div className="overflow-hidden rounded-[20px] border border-border">
            <button type="button" aria-expanded={advancedOpen} onClick={() => setAdvancedOpen((open) => !open)} className="flex min-h-[60px] w-full items-center gap-3 bg-muted/40 px-5 text-start"><span className="flex-1"><span className="block text-[15px] font-semibold">Advanced settings</span><span className="block text-[13px] text-muted-foreground">Most teams never need these.</span></span><ChevronDown className={cn("size-5 transition-transform", advancedOpen && "rotate-180")} /></button>
            {advancedOpen && <div className="flex flex-col gap-7 px-5 py-6">
              <RangeField label="How closely must your files match a question?" valueLabel={coverageWord} min={20} max={60} value={coveragePct} onChange={(value) => setBehaviorField("retrievalCoverageThreshold", value / 100)} left="Loose: uses more of your files" right="Strict: only close matches" />
              <div className="flex flex-wrap gap-4">
                <label className="flex min-w-0 flex-[2_1_240px] flex-col gap-1.5 text-sm font-semibold">Team alert template (WhatsApp)<Input className="min-h-12 rounded-[14px] font-normal" value={behavior.handoffTemplateName} onChange={(event) => setBehaviorField("handoffTemplateName", event.target.value)} /></label>
                <label className="flex min-w-0 flex-[1_1_120px] flex-col gap-1.5 text-sm font-semibold">Template language<Input className="min-h-12 rounded-[14px] font-normal" value={behavior.handoffTemplateLanguage} onChange={(event) => setBehaviorField("handoffTemplateLanguage", event.target.value)} /></label>
              </div>
              <div className="flex flex-col gap-2">
                <p className="text-sm font-semibold">Search model</p>
                <div className="flex flex-wrap gap-2.5"><select aria-label="Search model" className={cn(field, "min-w-0 flex-1 basis-64")} value={selectedProfile} onChange={(event) => setSelectedProfile(event.target.value)} disabled={working || jobBusy}><option value={`${reindex?.profile.provider}:${reindex?.profile.model}`}>{reindex?.profile.provider} / {reindex?.profile.model} ({t("ai.current")})</option>{reindex?.profiles.filter((profile) => `${profile.provider}:${profile.model}` !== `${reindex.profile.provider}:${reindex.profile.model}`).map((profile) => <option key={`${profile.provider}:${profile.model}`} value={`${profile.provider}:${profile.model}`}>{profile.provider} / {profile.model}</option>)}</select><Button className="min-h-12 rounded-full px-5 text-sm font-semibold" disabled={working || !selectedProfile || selectedProfile === `${reindex?.profile.provider}:${reindex?.profile.model}` || jobBusy} onClick={() => void startReindex("begin")}>{working && <Loader2 className="me-2 size-4 animate-spin" />}Switch and re-read files</Button></div>
                <p className="text-[13px] text-muted-foreground">Switching re-reads all your files in the background. The current setup keeps answering until the new one is ready.</p>
                {reindex?.job && reindex.job.status !== "ready" && <div className="flex flex-col gap-2 rounded-[14px] border border-border p-3 sm:flex-row sm:items-center sm:justify-between"><div><p className="text-sm font-medium">{reindex.job.status === "failed" ? t("ai.failed") : t("ai.indexing")} · {reindex.job.newEmbeddingProvider} / {reindex.job.newEmbeddingModel}</p><p className="text-xs text-muted-foreground">{reindex.job.documentCount} {t("ai.documents")}</p>{reindex.job.error && <p className="mt-1 text-xs text-destructive">{reindex.job.error}</p>}</div>{(reindex.job.status === "failed" || (clock > 0 && clock - Date.parse(reindex.job.updatedAt) > 120_000)) && <Button variant="outline" className="min-h-10" disabled={working} onClick={() => void startReindex("retry")}><RotateCcw className="me-2 size-4" />{t("ai.retry")}</Button>}</div>}
              </div>
              <div className="flex flex-col gap-2">
                <p className="text-sm font-semibold">Which AI wrote replies</p>
                {latency?.providers.length ? <div className="flex flex-wrap gap-2.5 text-[13px]">{latency.providers.map((provider) => <span key={`${provider.provider}-${provider.model}`} className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/40 px-3 py-1.5 font-medium">{provider.provider} / {provider.model} · {formatAiLatency(provider.p50)}<span className="font-normal text-muted-foreground">{provider.successes}/{provider.attempts} ok</span></span>)}</div> : <p className="text-[13px] text-muted-foreground">{t("ai.noProviderSamples")}</p>}
                <p className="text-[13px] text-muted-foreground">{t("ai.manualRecoveryNote")}</p>
              </div>
            </div>}
          </div>
        </section>
      </div>
      </fieldset>

      <aside className="sticky top-4 hidden w-[400px] shrink-0 self-start lg:block xl:w-[420px]">
        <AiTestChatCard
          variant="card"
          chat={testChat}
          behavior={behavior}
          lengthLabel={LENGTHS[lengthIndex].label}
          toneLabel={toneLabel}
          hasUnsavedDraft={hasUnsavedDraft}
          autoOn={autoOn}
          setupReady={setupReady}
          suggestions={chatSuggestions}
          apiBase={apiBase}
          companyName={companyInfo?.name}
          companyLogoUrl={companyInfo?.logoUrl}
          viewerAvatar={viewerInfo}
          voiceProviderConfigured={readiness?.voiceProviderConfigured === true}
          visionProviderConfigured={readiness?.visionProviderConfigured === true}
        />
      </aside>
    </div>

    {!readOnly && dirtyCount > 0 && <div className="pointer-events-none sticky bottom-5 z-20 flex justify-center">
      <div className="pointer-events-auto flex items-center gap-3 rounded-full bg-neutral-900 py-2.5 pe-2.5 ps-6 text-white shadow-[0_12px_32px_rgba(22,24,26,0.28)] dark:bg-neutral-800">
        <span className="text-sm font-medium">{dirtyCount} unsaved {dirtyCount === 1 ? "change" : "changes"}</span>
        <button type="button" disabled={working} onClick={() => setDraft(null)} className="min-h-11 rounded-full px-4 text-sm font-semibold underline disabled:opacity-50">Discard</button>
        <button type="button" disabled={working || !settings} onClick={() => void saveSettings({ behavior })} className="inline-flex min-h-11 items-center rounded-full bg-[#C9F27A] px-6 text-sm font-bold text-neutral-900 disabled:opacity-60">{working && <Loader2 className="me-2 size-4 animate-spin" />}Save changes</button>
      </div>
    </div>}

    <Sheet open={testOpen} onOpenChange={setTestOpen}>
      <SheetContent side="right" showCloseButton={false} className="w-full max-w-none gap-0 p-0 sm:max-w-md">
        <SheetTitle className="sr-only">{t("ai.testChat")}</SheetTitle>
        <AiTestChatCard
          variant="sheet"
          chat={testChat}
          behavior={behavior}
          lengthLabel={LENGTHS[lengthIndex].label}
          toneLabel={toneLabel}
          hasUnsavedDraft={hasUnsavedDraft}
          autoOn={autoOn}
          setupReady={setupReady}
          suggestions={chatSuggestions}
          apiBase={apiBase}
          companyName={companyInfo?.name}
          companyLogoUrl={companyInfo?.logoUrl}
          viewerAvatar={viewerInfo}
          voiceProviderConfigured={readiness?.voiceProviderConfigured === true}
          visionProviderConfigured={readiness?.visionProviderConfigured === true}
          onClose={() => setTestOpen(false)}
          onNavigateHealth={navigateToHealth}
        />
      </SheetContent>
    </Sheet>
  </div>;
}
