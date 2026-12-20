"use client";
import Image from "next/image";
import Link from "next/link";
import dynamic from "next/dynamic";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  BrainCircuit,
  Check,
  CheckCheck,
  ChevronRight,
  Clock3,
  Copy,
  Download,
  Eye,
  FileText,
  History,
  Filter,
  Info,
  Loader2,
  Lock,
  Maximize2,
  MessageCircle,
  Mic,
  MoreHorizontal,
  Paperclip,
  Plus,
  ReceiptText,
  RefreshCw,
  Reply,
  Search,
  X,
  Pause,
  Play,
  UserRoundCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { WhatsAppMonoIcon } from "@/components/ui/whatsapp-mono-icon";
import { Input } from "@/components/ui/input";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { AppHeaderSlot, AppHeaderTitleSlot } from "@/components/app-header-slot";
import { InboxConversationSkeleton, InboxListSkeleton } from "@/components/loading/inbox-skeletons";
import { InboxRefreshButton } from "@/components/inbox/refresh-button";
import { useSetMobileHeaderActions } from "@/components/mobile-header-actions";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useI18n } from "@/components/language-provider";
import { ReplyWindowAvatarRing, ReplyWindowMeter } from "@/components/whatsapp/inbox/reply-window-meter";
import {
  freeFormAllowed,
  freeFormConversionAllowed,
  mediaKind,
  mediaLimit,
  allowedMimes,
  mergeSentPayload,
  renderFreeFormText,
  slots,
  templateFreeFormConvertible,
  type Conversation,
  type InboxMessage,
  type InboxTemplate,
  type InboxTemplatesResponse,
  type InboxPayload,
  templateVariableValues,
} from "@/lib/whatsapp/inbox/types";
import { normalizeInboxTemplateParameter } from "@/lib/whatsapp/inbox/bank-details";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  readInboxAssignees,
  readInboxContacts,
  readInboxList,
  readInboxTemplates,
  readInboxThread,
  writeInboxAssignees,
  writeInboxContacts,
  writeInboxList,
  writeInboxTemplates,
  writeInboxThread,
  type InboxAttachmentSnapshot,
  type InboxListSnapshot,
  type InboxPaymentReceiptSnapshot,
  type InboxThreadSnapshot,
} from "@/lib/whatsapp/inbox/client-cache";
import { PaymentProofCard, type OpenReceivableOption } from "@/components/whatsapp/inbox/payment-proof-card";
import { HandoffAssistCard } from "@/components/whatsapp/inbox/handoff-assist-card";
import type { HandoffBriefPayload, HandoffTemplateSuggestion } from "@/lib/whatsapp/ai/handoff-assist-core";
import { summarizeReactions } from "@/lib/whatsapp/inbox/reactions";
import { autoResumeAt } from "@/lib/whatsapp/ai/auto-resume";
import { appendInboxPage, isCurrentInboxRequest, mergeInboxConversationUpdate, mergeInboxMessage, mergeInboxThreadMessage, reconcileInboxRead } from "@/lib/whatsapp/inbox/state";
import { conversationDisplayName, filterAndRankConversationsLocally, highlightSearchSegments, latestSentInvoiceNumber, templateCustomerName } from "@/lib/whatsapp/inbox/search";
import { WhatsAppContactAvatar } from "@/components/whatsapp/inbox/contact-avatar";
import { ContactDetailsDialog } from "@/components/whatsapp/inbox/contact-details-dialog";
import { NotOnWhatsAppBadge, NotOnWhatsAppNotice } from "@/components/whatsapp/inbox/not-on-whatsapp-badge";
import { getInboxTemplateLabel, normalizeWhatsAppBody, renderWhatsAppText } from "@/lib/whatsapp/inbox/presentation";
import type { InboxContactOption } from "@/components/whatsapp/inbox/new-conversation-dialog";
import {
  getPreviewList,
  getPreviewOpenReceivables,
  getPreviewThread,
  PREVIEW_CONVERSATION_ID,
} from "@/lib/whatsapp/inbox/preview-data";
import {
  AttachmentFileIcon,
  describeInboxAttachment,
  prefetchInboxPdfBlob,
  type AttachmentPreviewItem,
} from "@/components/whatsapp/inbox/attachment-preview-utils";
const AttachmentPreviewModal = dynamic(() => import("@/components/whatsapp/inbox/attachment-preview-modal").then((module) => module.AttachmentPreviewModal));
const NewConversationDialog = dynamic(() => import("@/components/whatsapp/inbox/new-conversation-dialog").then((module) => module.NewConversationDialog));
const TemplateDialog = dynamic(() => import("@/components/whatsapp/inbox/template-dialog").then((module) => module.TemplateDialog));
const EMPTY_RECEIVABLES: OpenReceivableOption[] = [];
async function api<T>(path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const r = await fetch(`/api/whatsapp/inbox/${path}`, {
    method: body ? "POST" : "GET",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
    signal,
  });
  const data = await r.json();
  if (!r.ok) throw new Error(data.error ?? "Request failed");
  return data;
}
type List = InboxListSnapshot;
type Thread = InboxThreadSnapshot;
/** Focus, visibility and reconnect events can fire together; one list and thread reload covers them. */
const INBOX_RECONCILE_MIN_GAP_MS = 10_000;
const relativeFormatters = new Map<string, Intl.RelativeTimeFormat>();
const dateFormatters = new Map<string, Intl.DateTimeFormat>();
const messageDateFormatters = new Map<string, Intl.DateTimeFormat>();
const messageTimeFormatters = new Map<string, Intl.DateTimeFormat>();
function formatAiDuration(value: unknown) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return "—";
  return value >= 1000 ? `${(value / 1000).toFixed(2)} s` : `${Math.round(value)} ms`;
}
/** Formatted time the AI resumes on its own for a needs-human conversation, or null when it is not flagged. */
function autoResumeLabel(needsHumanSince: string | null | undefined, locale: string) {
  const at = autoResumeAt(needsHumanSince);
  return at ? new Date(at).toLocaleString(locale === "ur-ar" ? "ur-PK-u-nu-latn" : "en-GB", { dateStyle: "medium", timeStyle: "short" }) : null;
}

function relativeConversationTime(value: string, locale: string) {
  const date = new Date(value);
  const delta = Math.max(0, Date.now() - date.getTime());
  const formatterLocale = locale === "ur-ar" ? "ur-PK-u-nu-latn" : "en";
  let relative = relativeFormatters.get(formatterLocale);
  if (!relative) { relative = new Intl.RelativeTimeFormat(formatterLocale, { numeric: "auto" }); relativeFormatters.set(formatterLocale, relative); }
  if (delta < 60_000) return relative.format(0, "minute");
  if (delta < 3_600_000) return relative.format(-Math.floor(delta / 60_000), "minute");
  if (delta < 86_400_000) return relative.format(-Math.floor(delta / 3_600_000), "hour");
  if (delta < 7 * 86_400_000) return relative.format(-Math.floor(delta / 86_400_000), "day");
  let formatter = dateFormatters.get(formatterLocale);
  if (!formatter) { formatter = new Intl.DateTimeFormat(formatterLocale === "en" ? "en-GB" : formatterLocale, { day: "numeric", month: "short" }); dateFormatters.set(formatterLocale, formatter); }
  return formatter.format(date);
}

function HighlightedText({ text, query, selected }: { text: string; query: string; selected?: boolean }) {
  const segments = useMemo(() => highlightSearchSegments(text, query), [text, query]);
  if (!query.trim() || segments.length <= 1) return <>{text}</>;
  return (
    <>
      {segments.map((segment, index) =>
        segment.highlight ? (
          <mark
            key={index}
            className={cn(
              "rounded-[3px] px-0.5 text-inherit",
              selected
                ? "bg-foreground/15 font-semibold"
                : "bg-[var(--color-lime)]/75 font-semibold text-foreground dark:bg-[var(--color-lime)]/35",
            )}
          >
            {segment.text}
          </mark>
        ) : (
          <span key={index}>{segment.text}</span>
        ),
      )}
    </>
  );
}

const ConversationRow = memo(function ConversationRow({ conversation: c, selected, highlighted = false, showDivider = false, searchQuery = "", locale, lazyAvatar = false, onSelect, onPrefetch }: {
  conversation: Conversation;
  selected: boolean;
  highlighted?: boolean;
  showDivider?: boolean;
  searchQuery?: string;
  locale: string;
  lazyAvatar?: boolean;
  onSelect: (id: string) => void;
  onPrefetch?: (id: string) => void;
}) {
  const { t } = useI18n();
  const hoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
  }, []);
  const titleLocale = locale === "ur-ar" ? "ur-PK-u-nu-latn" : "en-GB";
  const displayName = conversationDisplayName(c);
  const trimmedQuery = searchQuery.trim();
  const showPhoneSubline = Boolean(
    trimmedQuery &&
    c.matchSource === "phone" &&
    c.recipient &&
    displayName !== `+${c.recipient}`,
  );
  const showMatchedSnippet = Boolean(trimmedQuery && c.matchedSnippet);
  return <button
    type="button"
    onClick={() => onSelect(c.id)}
    onPointerDown={() => {
      if (!selected) onPrefetch?.(c.id);
    }}
    onPointerEnter={() => {
      if (selected || !onPrefetch) return;
      if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = setTimeout(() => {
        hoverTimerRef.current = null;
        onPrefetch(c.id);
      }, 80);
    }}
    onPointerLeave={() => {
      if (hoverTimerRef.current) {
        clearTimeout(hoverTimerRef.current);
        hoverTimerRef.current = null;
      }
    }}
    className={cn(
      "relative mx-2 my-0.5 flex min-h-[72px] w-[calc(100%-1rem)] items-center gap-3 rounded-2xl px-3 py-3 text-start transition-colors hover:bg-muted/70 focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
      highlighted && !selected && "bg-muted/70 ring-2 ring-inset ring-ring/40",
      selected && "bg-[var(--color-lime)] hover:bg-[var(--color-lime)] dark:bg-[color-mix(in_oklab,var(--color-lime)_30%,var(--card))] dark:hover:bg-[color-mix(in_oklab,var(--color-lime)_30%,var(--card))]",
    )}
  >
    <ReplyWindowAvatarRing lastInboundAt={c.lastInboundAt} srLabel>
      <WhatsAppContactAvatar seed={c.recipient || c.id} label={displayName} size={48} className="size-12" lazy={lazyAvatar} />
    </ReplyWindowAvatarRing>
    <div className="min-w-0 flex-1">
      <div className="flex justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2">
          <span className={cn("truncate text-sm", c.unread > 0 ? "font-semibold" : "font-medium")}>
            {trimmedQuery ? <HighlightedText text={displayName} query={trimmedQuery} selected={selected} /> : displayName}
          </span>
          {c.notOnWhatsAppAt && <NotOnWhatsAppBadge compact />}
          {c.needsHuman && <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap text-amber-800 dark:text-amber-200"><span className="size-1.5 rounded-full bg-amber-500" aria-hidden />{t("inbox.needsHumanFilter")}</span>}
        </span>
        <time dir="ltr" dateTime={c.lastMessageAt} title={new Date(c.lastMessageAt).toLocaleString(titleLocale)} className={cn("shrink-0 text-[11px] tabular-nums", c.unread > 0 ? "text-emerald-700 dark:text-emerald-300" : "text-muted-foreground")}>{relativeConversationTime(c.lastMessageAt, locale)}</time>
      </div>
      {showPhoneSubline && (
        <div dir="ltr" className="mt-0.5 truncate text-[11px] tabular-nums text-muted-foreground">
          <HighlightedText text={`+${c.recipient}`} query={trimmedQuery} selected={selected} />
        </div>
      )}
      <div className="mt-1.5 flex items-center gap-2">
        <span className={cn("min-w-0 flex-1 truncate text-[13px]", c.unread > 0 ? "font-medium text-foreground/80" : "text-muted-foreground")}>
          {showMatchedSnippet ? (
            <>
              <span className="me-1.5 inline-block rounded bg-muted px-1 py-0.5 text-[10px] font-medium text-foreground/70">{t("inbox.matchedMessage")}</span>
              {renderWhatsAppText(c.matchedSnippet ?? "", (part) => (
                <HighlightedText text={part} query={trimmedQuery} selected={selected} />
              ))}
            </>
          ) : trimmedQuery ? (
            renderWhatsAppText(c.preview ?? "", (part) => (
              <HighlightedText text={part} query={trimmedQuery} selected={selected} />
            ))
          ) : (
            renderWhatsAppText(c.preview ?? "")
          )}
        </span>
        {c.unread > 0 && <span className="min-w-5 rounded-full bg-[var(--color-forest)] px-1.5 text-center text-[10px] font-semibold leading-5 text-white tabular-nums">{c.unread > 99 ? "99+" : c.unread}</span>}
      </div>
    </div>
    {showDivider && (
      <span
        aria-hidden="true"
        className="pointer-events-none absolute start-[72px] end-3 -bottom-px h-px bg-border/65"
      />
    )}
  </button>;
});
export function WhatsAppInbox({
  previewMode = false,
  draftScope = "preview",
  initialList = null,
  initialThread = null,
  initialSelected = null,
  sendOnly = false,
  canViewHistory = true,
}: {
  /** Delivery history lives in WhatsApp Billing, a separate permission; hide the link when it is not granted. */
  canViewHistory?: boolean;
  /** Company sends through the shared Amekit Sales and Collect number: read-only list of what it sent, no replies received. */
  sendOnly?: boolean;
  previewMode?: boolean;
  draftScope?: string;
  initialList?: List | null;
  initialThread?: Thread | null;
  initialSelected?: string | null;
}) {
  const { t, locale, dir } = useI18n();
  const searchParams = useSearchParams();
  const routeConversation = searchParams.get("conversation");
  const setMobileHeaderActions = useSetMobileHeaderActions();
  const cachedInitialList = readInboxList(draftScope, "", false, "all")?.value ?? null;
  const [list, setList] = useState<List | null>(initialList ?? cachedInitialList);
  const [selected, setSelected] = useState<string | null>(
    initialSelected ?? (previewMode ? PREVIEW_CONVERSATION_ID : null),
  );
  const [thread, setThread] = useState<Thread | null>(() => initialThread ?? (initialSelected ? readInboxThread(draftScope, initialSelected)?.value ?? null : null));
  const inboxUnreadCount = list?.unread;
  const listedConversation = list?.conversations.find((conversation) => conversation.id === selected);
  const active = thread?.conversation
    ? {
        ...thread.conversation,
        partyName: thread.conversation.partyName?.trim() || listedConversation?.partyName || thread.party?.name || null,
      }
    : listedConversation;
  const [q, setQ] = useState("");
  const [unread, setUnread] = useState(false);
  const [aiFilter, setAiFilter] = useState<"all" | "needsHuman" | "mine" | "unassigned" | "notOnWhatsApp">("all");
  const [searchLoading, setSearchLoading] = useState(false);
  const [keyboardIndex, setKeyboardIndex] = useState(-1);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const knownConversationsRef = useRef<Map<string, Conversation>>(
    new Map((initialList?.conversations ?? cachedInitialList?.conversations ?? []).map((c) => [c.id, c])),
  );
  const rememberConversations = useCallback((rows: Conversation[]) => {
    const map = knownConversationsRef.current;
    for (const row of rows) {
      map.delete(row.id);
      map.set(row.id, { ...row, matchedSnippet: undefined, matchSource: undefined });
    }
    while (map.size > 500) map.delete(map.keys().next().value!);
  }, []);
  const inboxTab = aiFilter === "needsHuman" ? "human" : "all";
  const filterMenuValue = unread ? "unread" : aiFilter === "mine" || aiFilter === "unassigned" || aiFilter === "notOnWhatsApp" ? aiFilter : "all";
  const [context, setContext] = useState(false);
  const [aiActionBusy, setAiActionBusy] = useState(false);
  const [assignees, setAssignees] = useState<Array<{ id: string; name: string; role: string }>>(() => readInboxAssignees(draftScope) ?? []);
  const [aiAudit, setAiAudit] = useState<{ runs: NonNullable<Thread["aiRuns"]>; events: NonNullable<Thread["aiEvents"]>; notifications: Array<{ handoffRunId: string; channel: string; recipient: string; status: string; error?: string | null }> } | null>(null);
  const [aiAuditLoading, setAiAuditLoading] = useState(false);
  const [isXl, setIsXl] = useState(false);
  const workspaceRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const workspace = workspaceRef.current;
    if (!workspace) return;
    const observer = new ResizeObserver(([entry]) => setIsXl(entry.contentRect.width >= 1180));
    observer.observe(workspace);
    return () => observer.disconnect();
  }, []);
  const [newOpen, setNewOpen] = useState(false);
  const [contactsLoading, setContactsLoading] = useState(false);
  const [contacts, setContacts] = useState<InboxContactOption[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [filePreview, setFilePreview] = useState("");
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [reply, setReply] = useState<InboxMessage | null>(null);
  const [picker, setPicker] = useState(false);
  const [templates, setTemplates] = useState<InboxTemplate[]>([]);
  const [templateDefaults, setTemplateDefaults] = useState<Record<string, string>>({});
  const [template, setTemplate] = useState<InboxTemplate | null>(null);
  const [templateError, setTemplateError] = useState("");
  const [values, setValues] = useState<Record<string, string>>({});
  const [headerFile, setHeaderFile] = useState<File | null>(null);
  const [headerFilePreview, setHeaderFilePreview] = useState("");
  const [templateLoading, setTemplateLoading] = useState(false);
  const working = useRef(false);
  const draftsKey = `jadeedx-whatsapp-drafts:${draftScope}`;
  const draftsReady = useRef(false);
  const initialListConsumed = useRef(false);
  const initialThreadId = useRef(initialThread?.conversation.id ?? null);
  const [moreLoading, setMoreLoading] = useState(false);
  const moreLoadingRef = useRef(false);
  const inFlightPrefetchRef = useRef<Set<string>>(new Set());
  const listRequest = useRef(0);
  const threadRequest = useRef(0);
  const readSequence = useRef<Record<string, number>>({});
  const [newSinceBottom, setNewSinceBottom] = useState(0);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [threadLoading, setThreadLoading] = useState(false);
  const [realtimeConnected, setRealtimeConnected] = useState(previewMode);
  const [realtimeState, setRealtimeState] = useState<"connecting" | "connected" | "unavailable" | "paused" | "off">(previewMode ? "connected" : "connecting");
  const everRealtimeConnected = useRef(previewMode);
  // Manual refresh: one in-flight run at a time; progress shows only as a spinner on the button.
  const [refreshing, setRefreshing] = useState(false);
  const refreshingRef = useRef(false);
  const [replyClock, setReplyClock] = useState(0);
  const [previewAttachmentId, setPreviewAttachmentId] = useState<string | null>(null);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const hasListHistory = useRef(false);
  const currentSelection = useRef(selected);
  useEffect(() => {
    if (!template) return;
    setValues((current) => templateVariableValues(template, templateDefaults, current));
  }, [template, templateDefaults]);
  useEffect(() => {
    currentSelection.current = selected;
    setPreviewAttachmentId(null);
  }, [selected]);
  const threadAttachmentItems = useMemo<AttachmentPreviewItem[]>(() => {
    if (!thread?.messages?.length) return [];
    const seen = new Set<string>();
    const items: AttachmentPreviewItem[] = [];
    const contactLabel = active?.profileName || active?.recipient || "";
    for (const message of thread.messages) {
      const attId = message.payload.attachmentId;
      if (!attId || seen.has(attId)) continue;
      seen.add(attId);
      const att = thread.attachments?.[attId];
      const caption = normalizeWhatsAppBody(message.payload.caption ?? message.payload.text ?? "");
      items.push({
        id: attId,
        messageId: message.id,
        type: message.payload.type,
        mime: att?.mime,
        filename: att?.filename,
        state: att?.state,
        url: att?.url,
        caption: caption || undefined,
        senderLabel: message.direction === "outbound" ? t("inbox.you") : contactLabel,
        createdAt: message.createdAt,
      });
    }
    return items;
  }, [thread?.messages, thread?.attachments, active?.profileName, active?.recipient, t]);
  const activePreviewIndex = useMemo(
    () => (previewAttachmentId ? threadAttachmentItems.findIndex((item) => item.id === previewAttachmentId) : -1),
    [previewAttachmentId, threadAttachmentItems],
  );
  const retryPreviewAttachment = useCallback(async (attachmentId: string) => {
    await api(`media/${attachmentId}/retry`, {});
  }, []);
  const scroll = useRef<HTMLDivElement>(null);
  const composerInput = useRef<HTMLTextAreaElement>(null);
  // The composer floats over the messages, so its real height (reply bar, attachment preview, handoff card, multi-line text) sets the list's bottom padding.
  const [composerHeight, setComposerHeight] = useState(0);
  const composerObserver = useRef<ResizeObserver | null>(null);
  const composerRef = useCallback((el: HTMLDivElement | null) => {
    composerObserver.current?.disconnect();
    composerObserver.current = null;
    if (!el) return;
    const update = () => setComposerHeight(Math.ceil(el.getBoundingClientRect().height));
    update();
    if (typeof ResizeObserver === "undefined") return;
    composerObserver.current = new ResizeObserver(update);
    composerObserver.current.observe(el);
  }, []);
  const bottom = useRef(true);
  const draft = selected ? (drafts[selected] ?? "") : "";
  const uploadInput = useRef<HTMLInputElement>(null);
  const listController = useRef<AbortController | null>(null);
  const threadController = useRef<AbortController | null>(null);
  const olderController = useRef<AbortController | null>(null);
  useEffect(() => {
    if (inboxUnreadCount == null) return;
    window.dispatchEvent(
      new CustomEvent("whatsapp-inbox:unread", {
        detail: { unread: inboxUnreadCount },
      }),
    );
  }, [inboxUnreadCount]);
  useEffect(() => {
    if (!file || !file.type.startsWith("image/")) {
      setFilePreview("");
      return;
    }
    const url = URL.createObjectURL(file);
    setFilePreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  useEffect(() => {
    if (!headerFile || !headerFile.type.startsWith("image/")) {
      setHeaderFilePreview("");
      return;
    }
    const url = URL.createObjectURL(headerFile);
    setHeaderFilePreview(url);
    return () => URL.revokeObjectURL(url);
  }, [headerFile]);
  useEffect(() => {
    const field = composerInput.current;
    if (!field) return;
    field.style.height = "auto";
    field.style.height = `${Math.min(field.scrollHeight, 128)}px`;
  }, [draft, selected]);
  useEffect(() => {
    try {
      const stored = sessionStorage.getItem(draftsKey);
      if (stored) setDrafts(JSON.parse(stored) as Record<string, string>);
    } catch {
      sessionStorage.removeItem(draftsKey);
    } finally {
      draftsReady.current = true;
    }
  }, [draftsKey]);
  useEffect(() => {
    if (!draftsReady.current) return;
    const timer = setTimeout(() => {
      try {
        sessionStorage.setItem(draftsKey, JSON.stringify(drafts));
      } catch {
        /* Keep the current draft in memory if browser storage is unavailable. */
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [drafts, draftsKey]);
  const syncRouteSelection = useCallback((requestedId: string | null) => {
    const id = requestedId ?? (previewMode && !window.matchMedia("(max-width: 639px)").matches ? PREVIEW_CONVERSATION_ID : null);
    if (id === currentSelection.current) return;
    if (id && !currentSelection.current && !hasListHistory.current) {
      const chatUrl = new URL(window.location.href);
      const listUrl = new URL(chatUrl);
      listUrl.searchParams.delete("conversation");
      window.history.replaceState(window.history.state, "", `${listUrl.pathname}${listUrl.search}${listUrl.hash}`);
      window.history.pushState(window.history.state, "", `${chatUrl.pathname}${chatUrl.search}${chatUrl.hash}`);
      hasListHistory.current = true;
    }
    if (!id) hasListHistory.current = false;
    currentSelection.current = id;
    setSelected(id);
  }, [previewMode]);
  useEffect(() => {
    syncRouteSelection(routeConversation);
    const onPopState = () => syncRouteSelection(new URL(window.location.href).searchParams.get("conversation"));
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [routeConversation, syncRouteSelection]);
  useEffect(() => {
    window.dispatchEvent(new CustomEvent("whatsapp-inbox:chat", {
      detail: { conversationId: selected, atLatest: bottom.current },
    }));
  }, [selected]);
  useEffect(() => {
    const onConnection = (event: Event) => {
      const detail = (event as CustomEvent<{ connected: boolean; state?: "connecting" | "connected" | "unavailable" | "paused" | "off" }>).detail;
      setRealtimeConnected(detail.connected);
      setRealtimeState(detail.state ?? (detail.connected ? "connected" : "connecting"));
    };
    window.addEventListener("whatsapp-inbox:connection", onConnection);
    // The bridge may have announced its state before this page mounted (e.g. live updates paused), so read it.
    const knownState = (window as Window & { __jadeedxInboxRealtimeState?: "connecting" | "connected" | "unavailable" | "paused" | "off" }).__jadeedxInboxRealtimeState;
    if (knownState && !previewMode) setRealtimeState(knownState);
    const connected = (window as Window & { __jadeedxInboxRealtimeConnected?: boolean }).__jadeedxInboxRealtimeConnected;
    if (typeof connected === "boolean") {
      setRealtimeConnected(connected);
      everRealtimeConnected.current ||= connected;
    }
    return () => window.removeEventListener("whatsapp-inbox:connection", onConnection);
  }, [previewMode]);
  useEffect(() => {
    setReplyClock(Date.now());
  }, []);
  const selectConversation = useCallback((id: string | null) => {
    const url = new URL(window.location.href);
    if (id) url.searchParams.set("conversation", id);
    else url.searchParams.delete("conversation");
    if (id && !currentSelection.current) {
      window.history.pushState({}, "", `${url.pathname}${url.search}${url.hash}`);
      hasListHistory.current = true;
    } else if (id) {
      window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
    }
    if (!id && hasListHistory.current) {
      window.history.back();
      return;
    }
    if (!id) window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
    if (!id) hasListHistory.current = false;
    currentSelection.current = id;
    if (id) setThread(readInboxThread(draftScope, id)?.value ?? null);
    setSelected(id);
  }, [draftScope]);
  const prefetchThread = useCallback((id: string) => {
    if (previewMode || !id || readInboxThread(draftScope, id)?.fresh || inFlightPrefetchRef.current.has(id)) return;
    inFlightPrefetchRef.current.add(id);
    void api<Thread>(`conversations/${id}`)
      .then((data) => {
        const previous = readInboxThread(draftScope, id)?.value;
        let messages = [...(previous?.messages ?? [])];
        for (const message of data.messages) {
          messages = mergeInboxMessage(messages, message);
        }
        const merged: Thread = {
          ...data,
          messages,
          attachments: { ...previous?.attachments, ...data.attachments },
          party: previous?.party,
          latestHandoffBriefId:
            data.latestHandoffBriefId !== undefined
              ? data.latestHandoffBriefId
              : (previous?.latestHandoffBriefId ?? null),
        };
        writeInboxThread(draftScope, id, merged, { active: currentSelection.current === id });
        if (currentSelection.current === id) setThread(merged);
      })
      .catch(() => {})
      .finally(() => {
        inFlightPrefetchRef.current.delete(id);
      });
  }, [draftScope, previewMode]);
  const refresh = useCallback(async () => {
    if (previewMode) {
      setList(getPreviewList(q, unread));
      setError("");
      setSearchLoading(false);
      return;
    }
    const request = ++listRequest.current;
    listController.current?.abort();
    const controller = new AbortController();
    listController.current = controller;
    setSearchLoading(true);
    try {
      const data = await api<List>(
        `conversations?q=${encodeURIComponent(q)}&unread=${unread ? "1" : "0"}&needsHuman=${aiFilter === "needsHuman" ? "1" : "0"}&assigned=${aiFilter === "mine" || aiFilter === "unassigned" || aiFilter === "notOnWhatsApp" ? aiFilter : ""}`,
        undefined,
        controller.signal,
      );
      if (!isCurrentInboxRequest(request, listRequest.current, controller.signal)) return;
      rememberConversations(data.conversations);
      setList(data);
      writeInboxList(draftScope, q.trim(), unread, data, aiFilter);
      setError("");
    } catch (e) {
      if (!isCurrentInboxRequest(request, listRequest.current, controller.signal)) return;
      setError(e instanceof Error ? e.message : "");
    } finally {
      if (isCurrentInboxRequest(request, listRequest.current, controller.signal)) {
        setSearchLoading(false);
      }
    }
  }, [aiFilter, draftScope, previewMode, q, rememberConversations, unread]);
  const loadThread = useCallback(async (force = false) => {
    if (!selected) return;
    if (previewMode) {
      setThread(getPreviewThread(selected));
      return;
    }
    const cached = readInboxThread(draftScope, selected);
    if (cached) setThread((current) => current?.conversation.id === selected ? current : cached.value);
    if (cached?.fresh && !force) {
      const lastSeq = cached.value.messages.at(-1)?.seq ?? 0;
      if (document.visibilityState === "visible" && document.hasFocus() && bottom.current && lastSeq > (readSequence.current[selected] ?? 0)) {
        readSequence.current[selected] = lastSeq;
        await api("read", { conversationId: selected, seq: lastSeq }).catch(() => { readSequence.current[selected] = 0; });
      }
      return;
    }
    setThreadLoading(true);
    const request = ++threadRequest.current;
    threadController.current?.abort();
    const controller = new AbortController();
    threadController.current = controller;
    let data: Thread;
    try {
      data = await api<Thread>(`conversations/${selected}`, undefined, controller.signal);
    } catch (e) {
      if (!isCurrentInboxRequest(request, threadRequest.current, controller.signal)) return;
      throw e;
    } finally {
      if (isCurrentInboxRequest(request, threadRequest.current, controller.signal)) setThreadLoading(false);
    }
    if (!isCurrentInboxRequest(request, threadRequest.current, controller.signal) || currentSelection.current !== selected) return;
    const previous = readInboxThread(draftScope, selected)?.value;
    let messages = [...(previous?.messages ?? [])];
    for (const message of data.messages) {
      messages = mergeInboxMessage(messages, message);
    }
    const merged: Thread = {
      ...data,
      messages,
      attachments: { ...previous?.attachments, ...data.attachments },
      party: previous?.party,
      latestHandoffBriefId:
        data.latestHandoffBriefId !== undefined
          ? data.latestHandoffBriefId
          : (previous?.latestHandoffBriefId ?? null),
    };
    writeInboxThread(draftScope, selected, merged);
    setThread(merged);
    const lastSeq = data.messages.at(-1)?.seq ?? 0;
    if (document.visibilityState === "visible" && document.hasFocus() && bottom.current && lastSeq > (readSequence.current[selected] ?? 0)) {
      readSequence.current[selected] = lastSeq;
      await api("read", { conversationId: selected, seq: lastSeq });
    }
  }, [draftScope, previewMode, selected]);
  const refreshInbox = useCallback(async () => {
    if (refreshingRef.current) return;
    refreshingRef.current = true;
    setRefreshing(true);
    // Only matters after the live socket gave up; otherwise there is nothing to reconnect.
    if (realtimeState === "paused") window.dispatchEvent(new CustomEvent("whatsapp-inbox:reconnect"));
    try {
      // Current data stays on screen and is merged in place. Only the list and the open thread are refetched.
      const [, threadResult] = await Promise.allSettled([refresh(), selected ? loadThread(true) : Promise.resolve()]);
      if (threadResult.status === "rejected") {
        setError(threadResult.reason instanceof Error ? threadResult.reason.message : t("inbox.error"));
      }
    } finally {
      refreshingRef.current = false;
      setRefreshing(false);
    }
  }, [loadThread, realtimeState, refresh, selected, t]);
  useEffect(() => {
    if (initialList) {
      rememberConversations(initialList.conversations);
      writeInboxList(draftScope, "", false, initialList, "all");
    }
    if (initialThread) writeInboxThread(draftScope, initialThread.conversation.id, initialThread);
  }, [draftScope, initialList, initialThread, rememberConversations]);
  useEffect(() => {
    if (!context || !selected || previewMode || thread?.party !== undefined) return;
    const controller = new AbortController();
    void api<Thread["party"]>(`conversations/${selected}/contact`, undefined, controller.signal)
      .then((party) => {
        setThread((current) => {
          if (!current || current.conversation.id !== selected) return current;
          const next = { ...current, party: party ?? null };
          writeInboxThread(draftScope, selected, next);
          return next;
        });
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        // Stop the dialog's contact skeleton; not cached, so the next open retries.
        setThread((current) => (current && current.conversation.id === selected && current.party === undefined ? { ...current, party: null } : current));
      });
    return () => controller.abort();
  }, [context, draftScope, previewMode, selected, thread?.party]);
  useEffect(() => {
    setKeyboardIndex(-1);
    if (previewMode) {
      void refresh();
      return;
    }
    if (!q && !unread && aiFilter === "all" && initialList && !initialListConsumed.current) {
      initialListConsumed.current = true;
      writeInboxList(draftScope, "", false, initialList, "all");
      return;
    }
    const trimmed = q.trim();
    const cached = readInboxList(draftScope, trimmed, unread, aiFilter);
    if (cached) {
      setList(cached.value);
      if (cached.fresh && trimmed) {
        setSearchLoading(false);
        return;
      }
    } else if (knownConversationsRef.current.size > 0) {
      // 0ms instant local filter from already-loaded conversations while server deep-search runs.
      setList((current) => {
        if (!current) return current;
        const localMatches = filterAndRankConversationsLocally(
          [...knownConversationsRef.current.values()],
          trimmed,
          {
            unreadOnly: unread,
            needsHumanOnly: aiFilter === "needsHuman",
            assignmentFilter: aiFilter === "mine" || aiFilter === "unassigned" || aiFilter === "notOnWhatsApp" ? aiFilter : "all",
            currentUserId: current.currentUserId,
          },
        );
        return { ...current, conversations: localMatches.slice(0, 25), hasMore: false, nextCursor: null };
      });
    }
    // Clearing search or switching filter tabs fires immediately (0ms); typing uses a short 120ms debounce.
    const delayMs = trimmed ? 120 : 0;
    if (delayMs === 0) {
      void refresh();
      return () => {
        listController.current?.abort();
        listRequest.current += 1;
      };
    }
    setSearchLoading(true);
    const timeout = setTimeout(() => void refresh(), delayMs);
    return () => {
      clearTimeout(timeout);
      listController.current?.abort();
      listRequest.current += 1;
    };
  }, [aiFilter, draftScope, initialList, previewMode, q, refresh, unread]);
  // Kept in a ref so re-running the effect (conversation switch, realtime state change) does not reset the gap.
  const lastReconcileAt = useRef(0);
  useEffect(() => {
    if (previewMode) return;
    // `force` is for the post-reconnect catch-up: it must not be dropped because a focus reconcile just ran.
    const reconcile = (force = false) => {
      if (document.visibilityState !== "visible" || realtimeState === "paused" || realtimeState === "off") return;
      const now = Date.now();
      if (!force && now - lastReconcileAt.current < INBOX_RECONCILE_MIN_GAP_MS) return;
      lastReconcileAt.current = now;
      void refresh();
      if (selected) void loadThread(true).catch((e) => setError(e instanceof Error ? e.message : t("inbox.error")));
    };
    const onConnection = (event: Event) => {
      const detail = (event as CustomEvent<{ connected: boolean }>).detail;
      if (detail.connected) {
        if (!everRealtimeConnected.current) {
          everRealtimeConnected.current = true;
          return;
        }
        reconcile(true);
      }
    };
    const onFocusOrVisible = () => reconcile();
    window.addEventListener("whatsapp-inbox:connection", onConnection);
    window.addEventListener("focus", onFocusOrVisible);
    document.addEventListener("visibilitychange", onFocusOrVisible);
    // Fallback only while a live socket is expected but down. Focus and visibility already reconcile, so no
    // timer runs when live updates are paused, switched off, or unavailable for this company (e.g. the shared
    // Amekit Sales and Collect number in send-only mode, where nothing ever pushes new messages to this tab).
    const timer = realtimeState === "paused" || realtimeState === "off" || realtimeState === "unavailable" ? undefined : setInterval(() => {
      if (!realtimeConnected && document.visibilityState === "visible") reconcile();
    }, 30_000);
    return () => {
      if (timer) clearInterval(timer);
      window.removeEventListener("whatsapp-inbox:connection", onConnection);
      window.removeEventListener("focus", onFocusOrVisible);
      document.removeEventListener("visibilitychange", onFocusOrVisible);
    };
  }, [loadThread, previewMode, realtimeConnected, realtimeState, refresh, selected, t]);
  useEffect(() => {
    if (previewMode) return;
    const onEvent = (event: Event) => {
      const detail = (event as CustomEvent<{ event: string; payload: Record<string, unknown> }>).detail;
      if (detail.event === "ai.run.updated") {
        const conversationId = String(detail.payload.conversationId ?? "");
        if (conversationId && conversationId === currentSelection.current) void loadThread(true).catch(() => {});
        return;
      }
      if (!detail.event.startsWith("message.") && !detail.event.startsWith("conversation.") && detail.event !== "read.updated" && detail.event !== "attachment.updated") return;
      if (detail.event === "read.updated") {
        const payload = detail.payload as { conversationId?: string; seq?: number; unread?: number };
        setList((current) => {
          if (!current || !payload.conversationId) return current;
          const next = reconcileInboxRead(current, payload.conversationId, payload.unread ?? current.unread, unread);
          writeInboxList(draftScope, q, unread, next, aiFilter);
          return next;
        });
        return;
      }
      const message = (detail.payload.message ?? detail.payload) as Partial<InboxMessage> & { conversationId?: string; conversation?: Partial<Conversation> };
      const conversation = (detail.payload.conversation ?? message.conversation) as Partial<Conversation> | undefined;
      const conversationId = message.conversationId ?? conversation?.id;
      if (!conversationId) return;
      const isInboundCreate = detail.event === "message.created" && message.direction === "inbound";
      if (conversation && (detail.event === "conversation.updated" || detail.event === "message.created" || detail.event === "message.updated")) {
        setList((current) => {
          if (!current) return current;
          const next = mergeInboxConversationUpdate(current, conversation as Partial<Conversation> & Pick<Conversation, "id">, {
            query: q,
            unreadOnly: unread,
            inboundCreated: isInboundCreate,
            needsHumanOnly: aiFilter === "needsHuman",
            assignmentFilter: aiFilter === "mine" || aiFilter === "unassigned" || aiFilter === "notOnWhatsApp" ? aiFilter : "all",
            assignedTo: current.currentUserId,
          });
          writeInboxList(draftScope, q, unread, next, aiFilter);
          return next;
        });
      }
      if (detail.event === "attachment.updated") {
        const attachment = detail.payload as { id?: string; state?: string };
        if (!attachment.id) return;
        const cached = readInboxThread(draftScope, conversationId)?.value;
        if (cached) {
          const next = { ...cached, attachments: { ...cached.attachments, [attachment.id]: { ...cached.attachments?.[attachment.id], id: attachment.id, mime: cached.attachments?.[attachment.id]?.mime ?? "application/octet-stream", filename: cached.attachments?.[attachment.id]?.filename ?? "", state: attachment.state ?? "ready" } } };
          writeInboxThread(draftScope, conversationId, next, { active: currentSelection.current === conversationId });
          if (currentSelection.current === conversationId) setThread(next);
        }
        return;
      }
      if (message.id && typeof message.seq === "number") {
        if (!bottom.current && message.direction === "inbound" && detail.event === "message.created") setNewSinceBottom((n) => n + 1);
        const cached = readInboxThread(draftScope, conversationId)?.value;
        if (cached) {
          const nextMessage = message as InboxMessage;
          const next = mergeInboxThreadMessage(cached, nextMessage);
          next.conversation = { ...next.conversation, ...conversation } as Conversation;
          writeInboxThread(draftScope, conversationId, next, { active: currentSelection.current === conversationId });
          if (currentSelection.current === conversationId) setThread(next);
        }
        if (conversationId === currentSelection.current && message.direction === "inbound" && bottom.current && document.visibilityState === "visible" && document.hasFocus()) {
          readSequence.current[conversationId] = message.seq;
          void api("read", { conversationId, seq: message.seq }).catch(() => { readSequence.current[conversationId] = 0; });
        }
      }
    };
    window.addEventListener("whatsapp-inbox:event", onEvent);
    return () => {
      window.removeEventListener("whatsapp-inbox:event", onEvent);
    };
  }, [aiFilter, draftScope, loadThread, previewMode, q, unread]);
  useEffect(() => {
    if (!selected) {
      setThreadLoading(false);
      setThread(null);
      return;
    }
    const cached = readInboxThread(draftScope, selected);
    setThread(cached?.value ?? null);
    if (initialThreadId.current === selected && cached?.fresh) {
      initialThreadId.current = null;
      const lastSeq = cached.value.messages.at(-1)?.seq ?? 0;
      if (!previewMode && document.visibilityState === "visible" && document.hasFocus() && lastSeq > (readSequence.current[selected] ?? 0)) {
        readSequence.current[selected] = lastSeq;
        void api("read", { conversationId: selected, seq: lastSeq }).catch(() => { readSequence.current[selected] = 0; });
      }
      return;
    }
    setFile(null);
    setReply(null);
    setNewSinceBottom(0);
    bottom.current = true;
    void loadThread().catch((e) => setError(e.message));
    return () => {
      threadController.current?.abort();
      olderController.current?.abort();
      threadRequest.current += 1;
    };
  }, [draftScope, loadThread, previewMode, selected]);
  useEffect(() => {
    if (!bottom.current || !thread?.messages.length) return;
    requestAnimationFrame(() => {
      if (scroll.current)
        scroll.current.scrollTop = scroll.current.scrollHeight;
    });
  }, [thread?.conversation.id, thread?.messages.length]);
  useEffect(() => {
    if (!active?.lastInboundAt) return;
    const expires = Date.parse(active.lastInboundAt) + 86_400_000 + 1;
    const timer = setTimeout(() => setReplyClock(Date.now()), Math.max(0, expires - Date.now()));
    return () => clearTimeout(timer);
  }, [active?.lastInboundAt]);
  async function upload(f: File) {
    if (!allowedMimes.has(f.type) || f.size > mediaLimit(f.type))
      throw new Error(t("inbox.invalidFile"));
    const a = await api<{ id: string; url: string }>("media", {
      mime: f.type,
      size: f.size,
      filename: f.name,
    });
    await new Promise<void>((resolve, reject) => {
      const request = new XMLHttpRequest();
      request.open("PUT", a.url);
      request.setRequestHeader("Content-Type", f.type);
      request.upload.onprogress = (event) => {
        if (event.lengthComputable) setUploadProgress(Math.round((event.loaded / event.total) * 100));
      };
      request.onload = () => request.status >= 200 && request.status < 300 ? resolve() : reject(new Error(t("inbox.error")));
      request.onerror = () => reject(new Error(t("inbox.error")));
      request.onabort = () => reject(new Error(t("inbox.error")));
      setUploadProgress(0);
      request.send(f);
    });
    await api(`media/${a.id}/complete`, {});
    return a.id;
  }
  async function submit(payload: InboxPayload, displayPayload?: InboxPayload) {
    if (!selected || busy) return;
    const conversationId = selected;
    await performSend(conversationId, payload, crypto.randomUUID(), draft, displayPayload);
  }
  // displayPayload is what the thread shows while the send is pending; the server decides what Meta receives.
  async function performSend(conversationId: string, payload: InboxPayload, requestId: string, submittedDraft: string, displayPayload: InboxPayload = payload): Promise<boolean> {
    if (busy) return false;
    setBusy(true);
    const localId = `pending:${requestId}`;
    const optimistic: InboxMessage = {
      id: localId,
      seq: (readInboxThread(draftScope, conversationId)?.value.messages.at(-1)?.seq ?? 0) + 0.5,
      requestId,
      direction: "outbound",
      status: "sending",
      payload: displayPayload,
      createdAt: new Date().toISOString(),
      error: "",
    };
    const cachedBeforeSend = readInboxThread(draftScope, conversationId)?.value;
    if (cachedBeforeSend) writeInboxThread(draftScope, conversationId, mergeInboxThreadMessage(cachedBeforeSend, optimistic), { active: currentSelection.current === conversationId });
    setThread((current) => {
      if (!current || current.conversation.id !== conversationId) return current;
      const next = { ...current, messages: [...current.messages, optimistic] };
      writeInboxThread(draftScope, conversationId, next, { active: currentSelection.current === conversationId });
      return next;
    });
    bottom.current = true;
    try {
      const m = await api<InboxMessage>("messages", {
        conversationId,
        requestId,
        payload,
      });
      const cached = readInboxThread(draftScope, conversationId)?.value;
      if (cached) {
        const pending = cached.messages.find((message) => message.id === localId || message.requestId === requestId);
        const merged = mergeInboxThreadMessage(cached, { ...m, payload: mergeSentPayload(m.payload, pending?.payload) });
        writeInboxThread(draftScope, conversationId, merged, { active: currentSelection.current === conversationId });
      }
      setThread((current) => {
        if (!current || current.conversation.id !== conversationId) return current;
        const matching = current.messages.find((message) => message.id === localId || message.requestId === requestId);
        const next = mergeInboxThreadMessage(current, { ...m, payload: mergeSentPayload(m.payload, matching?.payload) });
        writeInboxThread(draftScope, conversationId, next, { active: currentSelection.current === conversationId });
        return next;
      });
      const sent = (
        m.status === "sent" ||
        m.status === "delivered" ||
        m.status === "read"
      );
      if (sent) {
        setDrafts((d) => d[conversationId] === submittedDraft ? { ...d, [conversationId]: "" } : d);
        if (currentSelection.current === conversationId) setPicker(false);
      } else toast.error(m.error);
      return sent;
    } catch (e) {
      const uncertain = e instanceof TypeError;
      const errorMessage = uncertain ? t("inbox.unconfirmed") : e instanceof Error ? e.message : t("inbox.error");
      const cached = readInboxThread(draftScope, conversationId)?.value;
      if (cached) {
        const failed = cached.messages.map((message) => message.id === localId || message.requestId === requestId
          ? { ...message, status: uncertain ? "unconfirmed" : "failed", error: errorMessage }
          : message);
        writeInboxThread(draftScope, conversationId, { ...cached, messages: failed }, { active: currentSelection.current === conversationId });
      }
      setThread((current) => {
        if (!current || current.conversation.id !== conversationId) return current;
        const messages = current.messages.map((message) => message.id === localId || message.requestId === requestId
          ? { ...message, status: uncertain ? "unconfirmed" : "failed", error: errorMessage }
          : message);
        const next = { ...current, messages };
        writeInboxThread(draftScope, conversationId, next, { active: currentSelection.current === conversationId });
        return next;
      });
      toast.error(errorMessage);
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function sendDraft() {
    if (busy || working.current) return;
    const conversationId = selected;
    if (!conversationId) return;
    const submittedDraft = draft;
    const submittedFile = file;
    const submittedReply = reply;
    const requestId = crypto.randomUUID();
    working.current = true;
    setBusy(true);
    if (submittedFile) setUploading(true);
    try {
      const attachmentId = submittedFile ? await upload(submittedFile) : undefined;
      if (submittedFile) setUploading(false);
      const payload = {
        type: submittedFile ? mediaKind(submittedFile.type) : "text",
        text: submittedFile ? undefined : submittedDraft,
        caption: submittedFile ? submittedDraft : undefined,
        attachmentId,
        replyTo: submittedReply?.providerMessageId,
      };
      const sent = await performSend(conversationId, payload, requestId, submittedDraft);
      if (sent && currentSelection.current === conversationId) {
        setFile((current) => current === submittedFile ? null : current);
        setReply((current) => current === submittedReply ? null : current);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("inbox.error"));
    } finally {
      setUploading(false);
      setUploadProgress(null);
      working.current = false;
      setBusy(false);
    }
  }
  async function openTemplates() {
    setPicker(true);
    setTemplate(null);
    setTemplateError("");
    setValues({});
    setHeaderFile(null);
    const buildDefaults = (variableDefaults: Record<string, string>) => {
      const latestProof = [...(thread?.messages ?? [])]
        .reverse()
        .find((m) => typeof m.payload.paymentProof?.amount === "number" && m.payload.paymentProof.amount > 0)
        ?.payload.paymentProof;
      const latestReceiptAmount =
        latestProof?.amount ??
        thread?.paymentReceipts?.find((r) => typeof r.amount === "number" && r.amount > 0)?.amount ??
        null;
      const paymentDefaults: Record<string, string> = {
        ...(latestProof?.matchedInvoiceNo ? { invoice_no: latestProof.matchedInvoiceNo } : {}),
        ...(typeof latestProof?.remainingAfter === "number" && latestProof.remainingAfter > 0
          ? { remaining_balance: latestProof.remainingAfter.toLocaleString("en-PK", { maximumFractionDigits: 2 }) }
          : {}),
      };
      return {
        ...variableDefaults,
        customer_name: templateCustomerName(active),
        ...(latestSentInvoiceNumber(thread?.messages) ? { invoice_no: latestSentInvoiceNumber(thread?.messages) } : {}),
        ...paymentDefaults,
        ...(latestReceiptAmount
          ? { payment_amount: latestReceiptAmount.toLocaleString("en-PK", { maximumFractionDigits: 2 }) }
          : {}),
      };
    };
    const cachedTemplates = readInboxTemplates(draftScope);
    if (cachedTemplates) {
      setTemplates(cachedTemplates.templates);
      setTemplateDefaults(buildDefaults(cachedTemplates.variableDefaults));
      setTemplateLoading(false);
      return;
    }
    setTemplateDefaults({});
    setTemplateLoading(true);
    try {
      const data = await api<InboxTemplatesResponse>("templates");
      writeInboxTemplates(draftScope, { templates: data.templates, variableDefaults: data.variableDefaults });
      setTemplates(data.templates);
      setTemplateDefaults(buildDefaults(data.variableDefaults));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("inbox.error"));
    } finally {
      setTemplateLoading(false);
    }
  }
  async function sendTemplate() {
    if (!template || working.current) return;
    working.current = true;
    setBusy(true);
    try {
      const components: unknown[] = [];
      for (const component of template.components) {
        const parameters = slots(component.text).map((key) => ({
          type: "text",
          text: values[`${component.type}:${key}`] ?? "",
        }));
        if (component.type === "HEADER" && ["IMAGE", "VIDEO", "DOCUMENT"].includes(component.format ?? "")) {
          if (!headerFile) throw new Error(t("inbox.attach"));
          parameters.push({ type: "media", text: "", attachmentId: await upload(headerFile) } as { type: string; text: string; attachmentId: string });
        }
        if (parameters.length) components.push({ type: component.type.toLowerCase(), parameters });
        component.buttons?.forEach((button, index) => {
          if (slots(button.url).length) components.push({
            type: "button",
            index: String(index),
            parameters: [{ type: "text", text: values[`button:${index}`] ?? "" }],
          });
        });
      }
      const templatePayload: InboxPayload = { type: "template", template: { name: template.name, language: template.language, components } };
      // Window open: the server sends this same text as a plain message, so the thread should show the text.
      const freeFormText = freeFormConversionAllowed(active?.lastInboundAt ?? null) && templateFreeFormConvertible(template.components)
        ? renderFreeFormText(template.components, (componentType, key) =>
            normalizeInboxTemplateParameter(values[`${componentType}:${key}`] ?? "", key) || undefined)
        : "";
      const displayPayload: InboxPayload | undefined = freeFormText.trim() && freeFormText.length <= 4096
        ? { type: "text", text: freeFormText }
        : undefined;
      await submit(templatePayload, displayPayload);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("inbox.error"));
    } finally {
      setUploadProgress(null);
      working.current = false;
      setBusy(false);
    }
  }
  const writable = Boolean(list?.ready && list?.verified && list?.canSend);
  const canAssign = Boolean(list?.canAssign);
  const canConfirmPayment = Boolean(list?.canConfirmPayment);
  const canFree = writable && freeFormAllowed(active?.lastInboundAt ?? null, replyClock);
  // Reply window closed but templates can still be sent: the composer becomes a template-first bar.
  const templateOnly = Boolean(active && !previewMode && writable && !canFree);

  const [handoffBriefs, setHandoffBriefs] = useState<Record<string, { disabled?: boolean; brief: HandoffBriefPayload | null }>>({});
  const [handoffLoading, setHandoffLoading] = useState(false);
  const [handoffError, setHandoffError] = useState<string | null>(null);
  const [openReceivablesByConv, setOpenReceivablesByConv] = useState<Record<string, OpenReceivableOption[]>>({});
  const [receivablesLoading, setReceivablesLoading] = useState(false);
  const [transcribingMessageIds, setTranscribingMessageIds] = useState<Record<string, boolean>>({});
  const [extractingPaymentIds, setExtractingPaymentIds] = useState<Record<string, boolean>>({});

  const savedBriefId = thread?.conversation.id === selected ? (thread.latestHandoffBriefId ?? null) : null;
  const replyWindowState: "open" | "closed" | null =
    replyClock > 0
      ? freeFormAllowed(active?.lastInboundAt ?? null, replyClock)
        ? "open"
        : "closed"
      : null;
  const handoffBriefKey =
    selected && !previewMode && replyWindowState
      ? active?.needsHuman
        ? `${selected}:active:${active.handoffRunId ?? "none"}:${replyWindowState}`
        : savedBriefId
          ? `${selected}:saved:${savedBriefId}:${replyWindowState}`
          : null
      : null;
  const currentBriefEntry = handoffBriefKey ? handoffBriefs[handoffBriefKey] : undefined;
  // Same visibility rule HandoffAssistCard applies; the card owns the template action when shown.
  const showHandoffCard = Boolean(
    handoffBriefKey &&
      !previewMode &&
      !currentBriefEntry?.disabled &&
      (handoffLoading || currentBriefEntry?.brief || handoffError),
  );

  const commitHandoffBriefResult = useCallback(
    (
      convId: string,
      key: string,
      windowState: "open" | "closed",
      res: { disabled?: boolean; brief: HandoffBriefPayload | null },
    ) => {
      const entry = { disabled: res.disabled, brief: res.brief };
      setHandoffBriefs((prev) => ({
        ...prev,
        [key]: entry,
        ...(res.brief?.id ? { [`${convId}:saved:${res.brief.id}:${windowState}`]: entry } : {}),
      }));
      if (res.brief?.id) {
        const briefId = res.brief.id;
        setThread((current) => {
          if (!current || current.conversation.id !== convId || current.latestHandoffBriefId === briefId) {
            return current;
          }
          const next = { ...current, latestHandoffBriefId: briefId };
          writeInboxThread(draftScope, convId, next, { active: currentSelection.current === convId });
          return next;
        });
      }
    },
    [draftScope],
  );

  const hasPendingPaymentReceipt = useMemo(() => {
    if (!thread) return false;
    return (
      thread.messages.some((m) => m.payload.paymentProof?.status === "pending_review") ||
      Boolean(thread.paymentReceipts?.some((r) => r.status === "pending_review"))
    );
  }, [thread]);

  useEffect(() => {
    if (!selected || previewMode || !hasPendingPaymentReceipt || selected in openReceivablesByConv) return;
    let alive = true;
    const convId = selected;
    setReceivablesLoading(true);
    void api<{ receivables: OpenReceivableOption[] }>(`conversations/${convId}/open-receivables`)
      .then((res) => {
        if (!alive) return;
        setOpenReceivablesByConv((prev) => ({ ...prev, [convId]: res.receivables ?? [] }));
      })
      .catch(() => {
        if (!alive) return;
        setOpenReceivablesByConv((prev) => ({ ...prev, [convId]: [] }));
      })
      .finally(() => {
        if (alive) setReceivablesLoading(false);
      });
    return () => { alive = false; };
  }, [hasPendingPaymentReceipt, openReceivablesByConv, previewMode, selected]);

  useEffect(() => {
    setHandoffError(null);
    if (!handoffBriefKey || !selected || previewMode || !replyWindowState) {
      setHandoffLoading(false);
      return;
    }
    if (handoffBriefKey in handoffBriefs) {
      setHandoffLoading(false);
      return;
    }
    let alive = true;
    const convId = selected;
    const key = handoffBriefKey;
    const windowState = replyWindowState;
    setHandoffLoading(true);
    void api<{ disabled?: boolean; brief: HandoffBriefPayload | null }>(`conversations/${convId}/handoff-assist`)
      .then((res) => {
        if (!alive) return;
        commitHandoffBriefResult(convId, key, windowState, res);
      })
      .catch((err) => {
        if (!alive) return;
        setHandoffError(err instanceof Error ? err.message : t("inbox.error"));
      })
      .finally(() => {
        if (alive) setHandoffLoading(false);
      });
    return () => { alive = false; };
  }, [commitHandoffBriefResult, handoffBriefKey, handoffBriefs, previewMode, replyWindowState, selected, t]);

  const refreshHandoffBrief = useCallback(async () => {
    if (!selected || !handoffBriefKey || previewMode || !replyWindowState) return;
    const convId = selected;
    const key = handoffBriefKey;
    const windowState = replyWindowState;
    setHandoffLoading(true);
    setHandoffError(null);
    try {
      const res = await api<{ disabled?: boolean; brief: HandoffBriefPayload | null }>(
        `conversations/${convId}/handoff-assist?refresh=1`,
      );
      commitHandoffBriefResult(convId, key, windowState, res);
    } catch (err) {
      setHandoffError(err instanceof Error ? err.message : t("inbox.error"));
    } finally {
      setHandoffLoading(false);
    }
  }, [commitHandoffBriefResult, handoffBriefKey, previewMode, replyWindowState, selected, t]);

  const confirmPaymentReceipt = useCallback(
    async (input: {
      receiptId: string;
      /** Single-invoice confirm. */
      receivableId?: string;
      amount?: number;
      /** Combined payment: one entry per invoice the receipt pays. */
      allocations?: Array<{ receivableId: string; amount: number }>;
      customReplyText?: string;
      language?: "en" | "ur" | "ur-ar";
      resumeAi: boolean;
    }) => {
      if (!selected || previewMode) return;
      const convId = selected;
      const refreshAfter = async () => {
        setOpenReceivablesByConv((prev) => {
          const next = { ...prev };
          delete next[convId];
          return next;
        });
        await Promise.all([loadThread(true), ...(input.resumeAi ? [refresh()] : [])]);
      };
      try {
        const res = await api<{
          ok: true;
          replySent?: boolean;
          repliesSent?: number;
          replyError?: string;
        }>(`conversations/${convId}/payment-receipts/${input.receiptId}/confirm`, {
          ...(input.allocations
            ? { allocations: input.allocations }
            : { receivableId: input.receivableId, amount: input.amount, customReplyText: input.customReplyText }),
          language: input.language,
          sendReply: true,
          resumeAi: input.resumeAi,
        });
        const replied = input.allocations ? (res.repliesSent ?? 0) > 0 : Boolean(res.replySent);
        toast.success(replied ? t("inbox.paymentConfirmedToast") : t("inbox.paymentConfirmedNoReplyToast"));
        if (!replied && res.replyError) toast.warning(res.replyError);
        await refreshAfter();
      } catch (err) {
        toast.error(err instanceof Error ? err.message : t("inbox.error"));
        // A combined payment can stop part-way: reload so invoices already booked show as recorded.
        if (input.allocations) await refreshAfter().catch(() => undefined);
      }
    },
    [loadThread, previewMode, refresh, selected, t],
  );

  const dismissPaymentReceipt = useCallback(
    async (receiptId: string) => {
      if (!selected || previewMode) return;
      try {
        await api(`conversations/${selected}/payment-receipts/${receiptId}/dismiss`, {});
        await loadThread(true);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : t("inbox.error"));
      }
    },
    [loadThread, previewMode, selected, t],
  );

  const transcribeVoiceMessage = useCallback(
    async (messageId: string, force = false) => {
      if (!selected || previewMode) return;
      const convId = selected;
      setTranscribingMessageIds((prev) => ({ ...prev, [messageId]: true }));
      try {
        const res = await api<{
          ok: true;
          transcript: string;
          transcriptLanguage?: string | null;
          preferredReplyLanguage?: "en" | "ur" | "ur-ar";
        }>(`conversations/${convId}/messages/${messageId}/transcribe`, { force });
        setThread((current) => {
          if (!current || current.conversation.id !== convId) return current;
          const next = {
            ...current,
            messages: current.messages.map((item) =>
              item.id === messageId
                ? {
                    ...item,
                    payload: {
                      ...item.payload,
                      transcript: res.transcript,
                      transcriptLanguage: res.transcriptLanguage ?? null,
                      preferredReplyLanguage: res.preferredReplyLanguage,
                    },
                  }
                : item,
            ),
          };
          writeInboxThread(draftScope, convId, next);
          return next;
        });
        if (handoffBriefKey) {
          void refreshHandoffBrief();
        }
      } catch (err) {
        toast.error(err instanceof Error ? err.message : t("inbox.transcribeFailed"));
      } finally {
        setTranscribingMessageIds((prev) => {
          const next = { ...prev };
          delete next[messageId];
          return next;
        });
      }
    },
    [draftScope, handoffBriefKey, previewMode, refreshHandoffBrief, selected, t],
  );

  const extractPaymentFromMessage = useCallback(
    async (messageId: string, force = false) => {
      if (!selected || previewMode) return;
      const convId = selected;
      setExtractingPaymentIds((prev) => ({ ...prev, [messageId]: true }));
      try {
        const res = await api<{
          ok: true;
          isPaymentReceipt: boolean;
          summary?: string;
          paymentProof?: InboxPayload["paymentProof"];
          openReceivables?: OpenReceivableOption[];
        }>(`conversations/${convId}/messages/${messageId}/extract-payment`, { force });
        if (!res.isPaymentReceipt) {
          toast.info(res.summary ? `${t("inbox.notAPaymentReceipt")} (${res.summary})` : t("inbox.notAPaymentReceipt"));
        } else {
          if (Array.isArray(res.openReceivables)) {
            setOpenReceivablesByConv((prev) => ({ ...prev, [convId]: res.openReceivables! }));
          }
          if (res.paymentProof) {
            setThread((current) => {
              if (!current || current.conversation.id !== convId) return current;
              const next = {
                ...current,
                messages: current.messages.map((item) =>
                  item.id === messageId
                    ? { ...item, payload: { ...item.payload, paymentProof: res.paymentProof } }
                    : item,
                ),
              };
              writeInboxThread(draftScope, convId, next);
              return next;
            });
          } else {
            await loadThread(true);
          }
          if (handoffBriefKey) {
            void refreshHandoffBrief();
          }
        }
      } catch (err) {
        toast.error(err instanceof Error ? err.message : t("inbox.extractPaymentFailed"));
      } finally {
        setExtractingPaymentIds((prev) => {
          const next = { ...prev };
          delete next[messageId];
          return next;
        });
      }
    },
    [draftScope, handoffBriefKey, loadThread, previewMode, refreshHandoffBrief, selected, t],
  );

  const applySuggestedReply = useCallback(
    (text: string) => {
      if (!selected) return;
      if (!canFree) {
        void navigator.clipboard
          .writeText(text)
          .then(() => toast.success(t("inbox.copied")))
          .catch(() => toast.error(t("inbox.error")));
        return;
      }
      setDrafts((current) => ({ ...current, [selected]: text }));
      requestAnimationFrame(() => {
        const field = composerInput.current;
        if (!field) return;
        field.focus();
        field.style.height = "auto";
        field.style.height = `${Math.min(field.scrollHeight, 128)}px`;
      });
    },
    [canFree, selected, t],
  );

  const openSuggestedTemplate = useCallback(
    async (suggestion: HandoffTemplateSuggestion) => {
      if (!writable) return;
      setPicker(true);
      setTemplate(null);
      setTemplateError("");
      setValues({});
      setTemplateDefaults({});
      setHeaderFile(null);

      const latestReceiptAmount =
        [...(thread?.messages ?? [])]
          .reverse()
          .find((m) => typeof m.payload.paymentProof?.amount === "number" && m.payload.paymentProof.amount > 0)
          ?.payload.paymentProof?.amount ??
        thread?.paymentReceipts?.find((r) => typeof r.amount === "number" && r.amount > 0)?.amount ??
        null;
      const latestProof = [...(thread?.messages ?? [])]
        .reverse()
        .find((m) => typeof m.payload.paymentProof?.amount === "number" && m.payload.paymentProof.amount > 0)
        ?.payload.paymentProof;
      const paymentDefaults: Record<string, string> = {
        ...(latestProof?.matchedInvoiceNo ? { invoice_no: latestProof.matchedInvoiceNo } : {}),
        ...(typeof latestProof?.remainingAfter === "number" && latestProof.remainingAfter > 0
          ? { remaining_balance: latestProof.remainingAfter.toLocaleString("en-PK", { maximumFractionDigits: 2 }) }
          : {}),
      };

      const pickAndPrefill = (list: InboxTemplate[], defaults: Record<string, string>) => {
        const matched =
          list.find((item) => item.name === suggestion.templateName && item.language === suggestion.language) ??
          list.find((item) => item.name === suggestion.templateName) ??
          null;
        const mergedDefaults: Record<string, string> = {
          ...defaults,
          customer_name: templateCustomerName(active) || suggestion.variableValues.customer_name || "",
          ...(latestSentInvoiceNumber(thread?.messages) ? { invoice_no: latestSentInvoiceNumber(thread?.messages) } : {}),
          ...paymentDefaults,
          ...(latestReceiptAmount
            ? { payment_amount: latestReceiptAmount.toLocaleString("en-PK", { maximumFractionDigits: 2 }) }
            : {}),
          ...suggestion.variableValues,
        };
        setTemplateDefaults(mergedDefaults);
        if (matched) {
          setTemplate(matched);
          setValues(templateVariableValues(matched, mergedDefaults));
        }
      };

      const cachedTemplates = readInboxTemplates(draftScope);
      if (cachedTemplates) {
        setTemplates(cachedTemplates.templates);
        setTemplateLoading(false);
        pickAndPrefill(cachedTemplates.templates, cachedTemplates.variableDefaults);
        return;
      }
      setTemplateLoading(true);

      try {
        const data = await api<InboxTemplatesResponse>("templates");
        writeInboxTemplates(draftScope, { templates: data.templates, variableDefaults: data.variableDefaults });
        setTemplates(data.templates);
        pickAndPrefill(data.templates, data.variableDefaults);
      } catch (e) {
        toast.error(e instanceof Error ? e.message : t("inbox.error"));
      } finally {
        setTemplateLoading(false);
      }
    },
    [active?.profileName, draftScope, t, thread?.messages, thread?.paymentReceipts, writable],
  );
  const updateConversationState = async (action: "claim" | "pause" | "resume" | "assign", body: unknown = {}) => {
    if (!selected || previewMode) return;
    const convId = selected;
    setAiActionBusy(true);
    try {
      const updated = await api<Conversation>(`conversations/${convId}/${action}`, body);
      rememberConversations([updated]);
      setThread((current) => {
        if (!current || current.conversation.id !== convId) return current;
        const next = { ...current, conversation: { ...current.conversation, ...updated } };
        writeInboxThread(draftScope, convId, next);
        return next;
      });
      setList((current) => {
        if (!current) return current;
        const next = mergeInboxConversationUpdate(current, updated, {
          query: q,
          unreadOnly: unread,
          inboundCreated: false,
          needsHumanOnly: aiFilter === "needsHuman",
          assignmentFilter: aiFilter === "mine" || aiFilter === "unassigned" || aiFilter === "notOnWhatsApp" ? aiFilter : "all",
          assignedTo: current.currentUserId,
        });
        writeInboxList(draftScope, q.trim(), unread, next, aiFilter);
        return next;
      });
      if (unread || aiFilter !== "all") {
        void refresh();
      }
      if (context) {
        void api<typeof aiAudit>(`conversations/${convId}/audit`)
          .then((audit) => {
            if (currentSelection.current === convId) setAiAudit(audit);
          })
          .catch(() => {});
      }
    } catch (error) { toast.error(error instanceof Error ? error.message : t("inbox.error")); }
    finally { setAiActionBusy(false); }
  };
  useEffect(() => {
    if (!context || !selected || previewMode || sendOnly) {
      setAiAuditLoading(false);
      return;
    }
    let alive = true;
    setAiAudit(null);
    setAiAuditLoading(true);
    const cachedAssignees = readInboxAssignees(draftScope);
    if (cachedAssignees) setAssignees(cachedAssignees);
    void Promise.all([
      api<typeof aiAudit>(`conversations/${selected}/audit`),
      cachedAssignees
        ? Promise.resolve(cachedAssignees)
        : api<Array<{ id: string; name: string; role: string }>>("assignees").then((people) => {
            writeInboxAssignees(draftScope, people);
            return people;
          }),
    ]).then(([audit, people]) => {
      if (!alive) return;
      setAiAudit(audit);
      setAssignees(people);
    }).catch(() => {}).finally(() => {
      if (alive) setAiAuditLoading(false);
    });
    return () => { alive = false; };
  }, [context, draftScope, previewMode, selected, sendOnly]);
  const prefetchNewConversation = useCallback(() => {
    if (!writable || previewMode || readInboxContacts(draftScope)) return;
    void api<typeof contacts>("contacts")
      .then((data) => { writeInboxContacts(draftScope, data); setContacts(data); })
      .catch(() => {});
  }, [draftScope, previewMode, writable]);
  const openNewConversation = useCallback(() => {
    if (!writable) return;
    setNewOpen(true);
    const cachedContacts = readInboxContacts(draftScope);
    if (cachedContacts) {
      setContacts(cachedContacts);
      setContactsLoading(false);
      return;
    }
    setContactsLoading(true);
    void api<typeof contacts>("contacts")
      .then((data) => { writeInboxContacts(draftScope, data); setContacts(data); })
      .catch(() => {})
      .finally(() => setContactsLoading(false));
  }, [draftScope, writable]);
  const startConversation = useCallback(async (phone: string, partyId?: string) => {
    setBusy(true);
    try {
      const conversation = await api<Conversation>("conversations", { phone, partyId });
      rememberConversations([conversation]);
      setList((current) => {
        if (!current) return current;
        const next = mergeInboxConversationUpdate(current, conversation, {
          query: q,
          unreadOnly: unread,
          inboundCreated: false,
          needsHumanOnly: aiFilter === "needsHuman",
          assignmentFilter: aiFilter === "mine" || aiFilter === "unassigned" || aiFilter === "notOnWhatsApp" ? aiFilter : "all",
          assignedTo: current.currentUserId,
        });
        writeInboxList(draftScope, q.trim(), unread, next, aiFilter);
        return next;
      });
      selectConversation(conversation.id);
      setNewOpen(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("inbox.error"));
    } finally {
      setBusy(false);
    }
  }, [aiFilter, draftScope, q, rememberConversations, selectConversation, t, unread]);

  useEffect(() => {
    if (!setMobileHeaderActions) return;
    setMobileHeaderActions(
      <>
        {previewMode ? (
          <span
            role="status"
            aria-label={t("inbox.previewBanner")}
            title={t("inbox.previewBanner")}
            className="inline-flex h-8 items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 text-[11px] font-medium text-amber-800 dark:text-amber-200"
          >
            <Info className="size-3.5 shrink-0" aria-hidden />
            <span className="max-[380px]:hidden">{t("inbox.previewTag")}</span>
          </span>
        ) : null}
        <InboxRefreshButton label={t("inbox.refresh")} refreshing={refreshing} onRefresh={refreshInbox} />
        <Button
          variant="outline"
          size="icon"
          className="!size-10 !rounded-xl"
          aria-label={t("inbox.new")}
          title={t("inbox.new")}
          disabled={!writable}
          onClick={openNewConversation}
        >
          <Plus className="size-4" />
        </Button>
      </>,
    );
    return () => setMobileHeaderActions(null);
  }, [openNewConversation, previewMode, refreshInbox, refreshing, setMobileHeaderActions, t, writable]);

  const activeAssignee = active
    ? assignees.find((person) => person.id === active.assignedTo)?.name
      ?? (active.assignedTo ? active.assignedUserName ?? active.assignedTo : t("inbox.unassigned"))
    : t("inbox.unassigned");
  const contactPanel = (
    <div dir={dir} className="space-y-3 p-3 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:space-y-3 sm:px-4 sm:pt-4 sm:pb-[calc(1rem+env(safe-area-inset-bottom))] md:px-4 md:pt-4 md:pb-[calc(1rem+env(safe-area-inset-bottom))]">
      <section className="rounded-2xl bg-[var(--color-field)] p-3">
        <div className="flex min-w-0 items-center gap-3">
          {active && <WhatsAppContactAvatar seed={active.recipient || active.id} label={active.profileName || `+${active.recipient}`} size={40} className="size-10 ring-2 ring-card" />}
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-sm font-semibold tracking-tight text-foreground">
              {active?.profileName || active?.recipient}
            </h3>
            <p dir="ltr" className="mt-0.5 text-xs tabular-nums text-muted-foreground">
              +{active?.recipient}
            </p>
          </div>
        </div>
        <div className="mt-2.5 flex items-start gap-2 border-t border-border/60 pt-2.5 text-xs text-muted-foreground">
          <Clock3 className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          {active?.lastInboundAt ? <p className="min-w-0">
            <span className="font-medium text-foreground/75">{t("inbox.lastReply")}</span>{" "}
            <time dir="ltr" dateTime={active.lastInboundAt} className="tabular-nums">
              {new Date(active.lastInboundAt).toLocaleString(locale === "ur-ar" ? "ur-PK-u-nu-latn" : "en-GB")}
            </time>
          </p> : <p>{t("inbox.noReply")}</p>}
        </div>
      </section>

      {thread?.party && <dl className="grid grid-cols-1 gap-1.5 rounded-2xl border border-border/70 bg-card p-3 text-sm sm:grid-cols-2">
        {Object.entries(thread.party)
          .filter(([key, value]) => value && key !== "id")
          .map(([key, value]) => <div key={key} className="min-w-0 rounded-xl bg-muted/35 px-2.5 py-2">
            <dt className="text-[11px] font-medium capitalize text-muted-foreground">{key}</dt>
            <dd className="mt-0.5 break-words font-medium text-foreground">{value}</dd>
          </div>)}
      </dl>}

      {!previewMode && active?.notOnWhatsAppAt && <NotOnWhatsAppNotice />}

      {!previewMode && !sendOnly && active && <section className="overflow-hidden rounded-[20px] border border-border/70 bg-card shadow-sm">
        <div className="flex items-start justify-between gap-3 p-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[var(--color-violet-soft)] text-[var(--color-ink)]">
              <BrainCircuit className="size-4" aria-hidden />
            </span>
            <div className="min-w-0">
              <h4 className="text-sm font-semibold tracking-tight">{t("inbox.aiControls")}</h4>
              <p className="mt-0.5 truncate text-xs text-muted-foreground">{t("inbox.assignment")}: {activeAssignee}</p>
            </div>
          </div>
          <span className={cn("inline-flex min-h-6 shrink-0 items-center gap-1.5 rounded-full px-2 text-[10px] font-semibold", active.needsHuman ? "bg-amber-500/10 text-amber-800 dark:text-amber-200" : active.aiMode === "paused" ? "bg-muted text-muted-foreground" : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300")}>
            <span className={cn("size-1.5 rounded-full", active.needsHuman ? "bg-amber-500" : active.aiMode === "paused" ? "bg-muted-foreground" : "bg-emerald-500")} aria-hidden />
            {active.needsHuman ? t("inbox.needsHumanFilter") : active.aiMode === "paused" ? t("inbox.aiPaused") : t("inbox.aiActive")}
          </span>
        </div>
        {active.handoffReason && <div className="mx-3 mb-3 rounded-xl border border-amber-500/20 bg-amber-500/10 p-2.5">
          <p className="text-xs font-semibold text-amber-900 dark:text-amber-100">{t("inbox.handoffReason")}</p>
          <p className="mt-1 text-sm leading-relaxed text-foreground/85">{active.handoffReason}</p>
        </div>}
        {active.needsHuman && autoResumeLabel(active.needsHumanSince, locale) && <p className="mx-3 mb-3 text-xs text-muted-foreground">
          {t("inbox.aiAutoResumesAt")} <time dir="ltr" dateTime={autoResumeAt(active.needsHumanSince) ?? undefined}>{autoResumeLabel(active.needsHumanSince, locale)}</time>
        </p>}
        {writable && <div className="grid grid-cols-1 gap-2 border-t border-border/70 p-3">
          {active.needsHuman && <Button variant="default" className="min-h-10 w-full min-w-0 justify-center whitespace-normal rounded-xl leading-tight active:scale-[0.96] transition-transform" disabled={aiActionBusy} onClick={() => void updateConversationState("claim")}><UserRoundCheck className="me-2 size-4 shrink-0" />{t("inbox.claim")}</Button>}
          {active.aiMode === "paused"
            ? <Button variant="outline" className="min-h-10 w-full min-w-0 justify-center whitespace-normal rounded-xl bg-background leading-tight active:scale-[0.96] transition-transform" disabled={aiActionBusy} onClick={() => void updateConversationState("resume")}><Play className="me-2 size-4 shrink-0" />{t("inbox.resumeAi")}</Button>
            : <Button variant="outline" className="min-h-10 w-full min-w-0 justify-center whitespace-normal rounded-xl bg-background leading-tight active:scale-[0.96] transition-transform" disabled={aiActionBusy} onClick={() => void updateConversationState("pause")}><Pause className="me-2 size-4 shrink-0" />{t("inbox.pauseAi")}</Button>}
        </div>}
        {canAssign && <div className="border-t border-border/70 px-3 py-3">
          <div className="space-y-2">
            <span className="block text-xs font-semibold text-foreground">{t("inbox.assignTo")}</span>
            <ErpDropdown
              value={active.assignedTo ?? ""}
              options={[{ value: "", label: t("inbox.unassigned") }, ...assignees.map((person) => ({ value: person.id, label: person.name, description: person.role }))]}
              aria-label={t("inbox.assignTo")}
              size="md"
              matchTriggerWidth
              disabled={aiActionBusy}
              className="min-h-10 rounded-xl border-border/80 bg-[var(--color-field)] font-medium"
              onChange={(value) => void updateConversationState("assign", { assigneeId: value || null })}
            />
          </div>
        </div>}
      </section>}

      {!previewMode && !sendOnly && <section className="space-y-2">
        <div className="flex items-center justify-between gap-3">
          <h4 className="text-sm font-semibold tracking-tight">{t("inbox.latestAiRun")}</h4>
          {Boolean(aiAudit?.runs.length) && <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium tabular-nums text-muted-foreground">{aiAudit?.runs.length}</span>}
        </div>
        {aiAuditLoading && !aiAudit ? <div className="flex items-center gap-2.5 rounded-xl border border-border/70 bg-card/70 px-3 py-2.5">
          <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" aria-hidden />
          <p className="text-xs text-muted-foreground">{t("inbox.loading")}</p>
        </div> : !aiAudit?.runs.length ? <div className="flex items-center gap-2.5 rounded-xl border border-dashed border-border bg-card/70 px-3 py-2.5">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground"><BrainCircuit className="size-4" aria-hidden /></span>
          <p className="text-xs text-muted-foreground">{t("inbox.noAiRun")}</p>
        </div> : <div className="space-y-2.5">{aiAudit.runs.map((run) => {
          const decision = run.decision && typeof run.decision === "object" ? run.decision : {};
          const refs = (Array.isArray(decision.sources) ? decision.sources : run.sourceRefs ?? []).filter((item): item is Record<string, unknown> => !!item && typeof item === "object");
          const timings = run.timingsMs && typeof run.timingsMs === "object" ? run.timingsMs : null;
          const providerAttempts = Array.isArray(timings?.providerAttempts) ? timings.providerAttempts.filter((item): item is Record<string, unknown> => !!item && typeof item === "object") : [];
          const runStatusLabel: Record<string, string> = {
            answered: t("inbox.runAnswered"),
            handed_off: t("inbox.runHandedOff"),
            processing: t("inbox.runProcessing"),
            sending: t("inbox.sending"),
            received: t("inbox.runReceived"),
            skipped: t("inbox.runSkipped"),
            failed: t("inbox.failed"),
            stale: t("inbox.runStale"),
            unconfirmed: t("inbox.unconfirmed"),
          };
          return <article key={run.id} className="rounded-xl border border-border/70 bg-card p-3">
            <div className="flex items-start gap-3">
              <span className={cn("mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg", run.status === "answered" ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : run.status === "handed_off" ? "bg-amber-500/10 text-amber-800 dark:text-amber-200" : "bg-muted text-muted-foreground")}><BrainCircuit className="size-3.5" aria-hidden /></span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                  <span className="text-xs font-semibold">{runStatusLabel[run.status] ?? run.status.replaceAll("_", " ")}</span>
                  <time dateTime={run.createdAt} className="text-[11px] tabular-nums text-muted-foreground">{new Date(run.createdAt).toLocaleString(locale === "ur-ar" ? "ur-PK-u-nu-latn" : "en-GB")}</time>
                </div>
                {typeof decision.reason === "string" && <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{decision.reason}</p>}
                {timings && <details className="group mt-2 border-t border-border/60 pt-1.5">
                  <summary className="flex min-h-9 cursor-pointer list-none items-center justify-between gap-3 rounded-lg text-xs font-semibold text-foreground/80 outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
                    <span>{t("inbox.responseTime")}</span><span className="tabular-nums">{formatAiDuration(timings.customerResponse ?? timings.endToEnd)}</span>
                  </summary>
                  <div className="grid grid-cols-2 gap-x-3 gap-y-1 rounded-lg bg-muted/40 p-2.5 text-[11px] text-muted-foreground sm:grid-cols-3">
                    {([["ai.timing.preflight", "preflight"], ["ai.timing.mediaExtraction", "mediaExtraction"], ["ai.timing.embedding", "embedding"], ["ai.timing.retrieval", "retrieval"], ["ai.timing.generation", "generation"], ["ai.timing.sourceRecheck", "sourceRecheck"], ["ai.timing.sendReservation", "sendReservation"], ["ai.timing.metaSend", "metaSend"]] as const).map(([label, key]) => <span key={key} className="flex min-w-0 justify-between gap-2"><span className="truncate">{t(label)}</span><span className="shrink-0 tabular-nums">{formatAiDuration(timings[key])}</span></span>)}
                    {providerAttempts.map((attempt, index) => <span key={`${String(attempt.provider)}-${String(attempt.model)}-${index}`} className="col-span-2 flex min-w-0 justify-between gap-2 sm:col-span-3">
                      <span className="truncate">{String(attempt.provider)} / {String(attempt.model)} · {attempt.outcome === "success" ? t("inbox.notificationSent") : t("inbox.failed")}</span><span className="shrink-0 tabular-nums">{formatAiDuration(attempt.durationMs)}</span>
                    </span>)}
                  </div>
                </details>}
                {refs.length > 0 && <details className="group mt-2 border-t border-border/60 pt-1.5">
                  <summary className="flex min-h-9 cursor-pointer list-none items-center justify-between gap-3 rounded-lg text-xs font-semibold text-foreground/80 outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
                    <span className="inline-flex items-center gap-2"><FileText className="size-3.5 text-muted-foreground" aria-hidden />{t("inbox.sources")}</span>
                    <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] tabular-nums text-muted-foreground">{refs.length}</span>
                  </summary>
                  <div className="mt-1.5 space-y-1.5">
                    {refs.slice(0, 4).map((source, index) => <div key={`${String(source.chunkId ?? index)}`} className="rounded-lg bg-muted/40 p-2.5">
                      <p className="text-xs font-semibold">{String(source.title ?? "Knowledge")}</p>
                      {typeof source.excerpt === "string" && <p className="mt-1 line-clamp-3 text-xs leading-relaxed text-muted-foreground">{source.excerpt}</p>}
                    </div>)}
                  </div>
                </details>}
              </div>
            </div>
          </article>;
        })}</div>}
      </section>}

      {!previewMode && !sendOnly && Boolean(aiAudit?.events.length) && <section className="space-y-2">
        <h4 className="text-sm font-semibold tracking-tight">{t("inbox.events")}</h4>
        <div className="relative space-y-1 border-s border-border/80 ps-4">
          {aiAudit!.events.slice(0, 8).map((event) => <div key={event.id} className="relative flex items-start justify-between gap-3 py-1 text-xs before:absolute before:-start-[21px] before:top-2.5 before:size-2 before:rounded-full before:bg-[var(--color-forest)] before:ring-4 before:ring-background">
            <span className="min-w-0 text-foreground/85">{event.eventType === "handoff" ? t("inbox.handoffEvent") : event.eventType === "pause" ? t("inbox.pauseEvent") : event.eventType === "resume" ? t("inbox.resumeEvent") : event.eventType === "assign" ? t("inbox.assignEvent") : event.eventType === "human_reply" ? t("inbox.answerEvent") : event.eventType === "internal_note" ? t("inbox.internalNoteEvent") : event.eventType.replaceAll("_", " ")}</span>
            <time dateTime={event.createdAt} className="shrink-0 text-[10px] tabular-nums text-muted-foreground">{new Date(event.createdAt).toLocaleString(locale === "ur-ar" ? "ur-PK-u-nu-latn" : "en-GB")}</time>
          </div>)}
        </div>
      </section>}

      {!previewMode && !sendOnly && Boolean(aiAudit?.notifications.length) && <section className="space-y-2">
        <h4 className="text-sm font-semibold tracking-tight">{t("inbox.notifications")}</h4>
        <div className="overflow-hidden rounded-2xl border border-border/70 bg-card divide-y divide-border/60">
          {aiAudit!.notifications.map((notification, index) => <div key={`${notification.handoffRunId}-${notification.channel}-${notification.recipient}-${index}`} className="flex items-center justify-between gap-3 px-3 py-2.5">
            <div className="min-w-0">
              <p className="text-xs font-semibold capitalize">{notification.channel}</p>
              <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{notification.recipient}</p>
              {notification.error && <p className="mt-1 line-clamp-2 text-[11px] text-destructive">{notification.error}</p>}
            </div>
            <span className={cn("shrink-0 rounded-full px-2.5 py-1 text-[10px] font-semibold", notification.status === "sent" ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : notification.status === "failed" ? "bg-destructive/10 text-destructive" : notification.status === "unconfirmed" ? "bg-amber-500/10 text-amber-800 dark:text-amber-200" : "bg-muted text-muted-foreground")}>{notification.status === "sent" ? t("inbox.notificationSent") : notification.status === "skipped" ? t("inbox.notificationSkipped") : notification.status === "failed" ? t("inbox.notificationFailed") : notification.status === "unconfirmed" ? t("inbox.notificationUnconfirmed") : notification.status}</span>
          </div>)}
        </div>
      </section>}
    </div>
  );
  return (
    <div className="whatsapp-inbox-screen flex h-full min-h-0 flex-col">
      <AppHeaderTitleSlot>
        {previewMode ? (
          <span
            role="status"
            aria-label={t("inbox.previewBanner")}
            title={t("inbox.previewBanner")}
            className="inline-flex max-w-[min(34vw,34rem)] items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-[11px] font-medium leading-tight text-amber-800 dark:text-amber-200"
          >
            <Info className="size-3.5 shrink-0" aria-hidden />
            <span className="hidden xl:inline">{t("inbox.previewHeader")}</span>
            <span className="xl:hidden">{t("inbox.previewTag")}</span>
          </span>
        ) : sendOnly ? (
          <span className="inline-flex items-center rounded-full bg-sky-500/10 px-2.5 py-1 text-[11px] font-medium text-sky-800 dark:text-sky-200">
            {t("inbox.sendOnlyBadge")}
          </span>
        ) : list ? (
          <span
            className={cn(
              "inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-medium",
              list.ready
                ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                : "bg-amber-500/10 text-amber-800 dark:text-amber-200",
            )}
          >
            {list.ready ? t("inbox.connected") : t("inbox.attention")}
          </span>
        ) : null}
        {!previewMode && !realtimeConnected && realtimeState !== "off" && realtimeState !== "unavailable" && (
          <span role="status" aria-live="polite" className="ms-2 inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-[11px] text-muted-foreground">
            <span className={cn("size-1.5 rounded-full bg-amber-500", realtimeState === "connecting" && "animate-pulse")} />
            {realtimeState === "paused" ? t("inbox.liveUpdatesPaused") : t("inbox.reconnecting")}
          </span>
        )}
      </AppHeaderTitleSlot>
      <AppHeaderSlot>
        <div className="flex items-center gap-2">
          <InboxRefreshButton label={t("inbox.refresh")} refreshing={refreshing} onRefresh={refreshInbox} />
          {canViewHistory && <Button
            variant="outline"
            nativeButton={false}
            render={<Link href="/collections/whatsapp?tab=logs" />}
            aria-label={t("inbox.deliveryHistory")}
            title={t("inbox.deliveryHistory")}
            className="!h-10 !rounded-xl px-3"
          >
            <History className="size-4" />
            <span className="hidden xl:inline">{t("inbox.deliveryHistory")}</span>
          </Button>}
          {!sendOnly && <Button
            aria-label={t("inbox.new")}
            title={t("inbox.new")}
            disabled={!writable}
            className="!h-10 !rounded-xl px-3"
            onPointerEnter={prefetchNewConversation}
            onClick={openNewConversation}
          >
            <Plus className="size-4" />
            <span className="hidden xl:inline">{t("inbox.new")}</span>
          </Button>}
        </div>
      </AppHeaderSlot>
      {error && (
        <div role="alert" className="flex min-h-11 items-center justify-between gap-3 px-3 text-sm text-destructive">
          <span className="min-w-0 truncate">{error}</span>
          <Button variant="ghost" className="min-h-11 shrink-0" onClick={() => { setError(""); void refreshInbox(); }}>{t("inbox.retry")}</Button>
        </div>
      )}
      {!previewMode && !sendOnly && list && !list.verified ? (
        <p className="text-sm text-muted-foreground">
          {t("inbox.setupHelp")}{" "}
          <a className="underline" href="/settings/company">
            {t("inbox.settings")}
          </a>
        </p>
      ) : null}
      <div ref={workspaceRef} className="whatsapp-inbox-workspace flex min-h-0 flex-1 overflow-hidden bg-card md:gap-4 md:overflow-visible md:bg-transparent">
        <aside
          className={cn(
            "whatsapp-inbox-list flex min-w-0 shrink-0 flex-col border-e md:overflow-hidden md:rounded-3xl md:border-e-0 md:bg-card",
            selected && "whatsapp-inbox-list--selected",
          )}
        >
          <div className={cn("border-b", sendOnly ? "flex items-center gap-2 p-3" : "space-y-3 p-4")}>
            <label className={cn("flex h-11 items-center gap-2 rounded-full border bg-background px-3 text-muted-foreground focus-within:ring-2 focus-within:ring-ring/40", sendOnly && "min-w-0 flex-1")}>
              {searchLoading && q.trim() ? (
                <Loader2 className="size-4 shrink-0 animate-spin text-foreground/60" aria-hidden />
              ) : (
                <Search className="size-4 shrink-0" aria-hidden />
              )}
              <Input
                ref={searchInputRef}
                dir="auto"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={(e) => {
                  const rows = list?.conversations ?? [];
                  if (e.key === "Escape") {
                    e.preventDefault();
                    if (q) {
                      setQ("");
                      setKeyboardIndex(-1);
                    } else {
                      e.currentTarget.blur();
                    }
                  } else if (e.key === "ArrowDown" && rows.length > 0) {
                    e.preventDefault();
                    setKeyboardIndex((prev) => (prev + 1) % rows.length);
                  } else if (e.key === "ArrowUp" && rows.length > 0) {
                    e.preventDefault();
                    setKeyboardIndex((prev) => (prev <= 0 ? rows.length - 1 : prev - 1));
                  } else if (e.key === "Enter" && rows.length > 0) {
                    const target = keyboardIndex >= 0 ? rows[keyboardIndex] : (q.trim() && rows.length === 1 ? rows[0] : null);
                    if (target) {
                      e.preventDefault();
                      selectConversation(target.id);
                    }
                  }
                }}
                placeholder={t("inbox.search")}
                className="h-full border-0 bg-transparent p-0 shadow-none outline-none focus-visible:ring-0"
              />
              {q && (
                <button
                  type="button"
                  className="flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                  onClick={() => {
                    setQ("");
                    setKeyboardIndex(-1);
                    searchInputRef.current?.focus();
                  }}
                  aria-label={t("inbox.searchClear")}
                >
                  <X className="size-4" />
                </button>
              )}
            </label>
            <div className={cn(sendOnly ? "contents" : "flex min-w-0 items-stretch gap-2")}>
              {!sendOnly && <div dir="ltr" className="relative grid min-w-0 flex-1 grid-cols-2 gap-1 rounded-full bg-muted px-1">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-1 start-1 rounded-full bg-card shadow-sm transition-transform duration-300 ease-[cubic-bezier(0.175,0.885,0.32,1.275)] motion-reduce:transition-none"
                  style={{ width: "calc((100% - 0.75rem) / 2)", transform: `translateX(${inboxTab === "human" ? "calc(100% + 0.25rem)" : "0px"})` }}
                />
                {([
                  { id: "all", label: t("inbox.all") },
                  { id: "human", label: t("inbox.needsHumanFilter") },
                ] as const).map((tab) => (
                  <button
                    type="button"
                    aria-pressed={inboxTab === tab.id}
                    className="relative inline-flex min-h-11 min-w-0 flex-1 items-center justify-center gap-1 rounded-full px-2 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    key={tab.id}
                    onClick={() => {
                      setUnread(false);
                      setAiFilter(tab.id === "human" ? "needsHuman" : "all");
                    }}
                  >
                    <span className="relative z-10 truncate">{tab.label}</span>
                  </button>
                ))}
              </div>}
              <div className="size-11 shrink-0">
                <ErpDropdown
                  aria-label={`${t("inbox.aiFilter")}: ${t(filterMenuValue === "all" ? "inbox.all" : filterMenuValue === "unread" ? "inbox.unread" : filterMenuValue === "mine" ? "inbox.mine" : filterMenuValue === "notOnWhatsApp" ? "inbox.notOnWhatsApp" : "inbox.unassigned")}`}
                  value={filterMenuValue}
                  onChange={(value) => {
                    if (value === "unread") {
                      setUnread(true);
                      setAiFilter("all");
                    } else if (value === "mine" || value === "unassigned" || value === "notOnWhatsApp") {
                      setUnread(false);
                      setAiFilter(value);
                    } else {
                      setUnread(false);
                      setAiFilter("all");
                    }
                  }}
                  minMenuWidth={220}
                  iconOnly
                  leadingIcon={<Filter className="size-4" aria-hidden="true" />}
                  className={cn("erp-filter-select erp-filter-select--icon-only rounded-full !bg-background active:scale-[0.96]", filterMenuValue !== "all" && "erp-filter-select--active")}
                  options={sendOnly ? [
                    { value: "all", label: t("inbox.all") },
                    { value: "notOnWhatsApp", label: t("inbox.notOnWhatsApp") },
                  ] : [
                    { value: "all", label: t("inbox.all") },
                    {
                      value: "unread",
                      label: (list?.unread ?? 0) > 0
                        ? `${t("inbox.unread")} (${(list?.unread ?? 0) > 99 ? "99+" : list?.unread})`
                        : t("inbox.unread"),
                    },
                    { value: "mine", label: t("inbox.mine"), shortLabel: t("inbox.mineShort") },
                    { value: "unassigned", label: t("inbox.unassigned") },
                    { value: "notOnWhatsApp", label: t("inbox.notOnWhatsApp") },
                  ]}
                />
              </div>
            </div>
          </div>
          <div className="scrollbar-hide min-h-0 flex-1 overflow-y-auto overscroll-y-contain touch-pan-y">
            {q.trim() && list && (list.conversations.length > 0 || searchLoading) && (
              <div className="flex items-center justify-between px-4 pt-2 pb-1 text-[11px] font-medium text-muted-foreground">
                <span className="tabular-nums">
                  {searchLoading && list.conversations.length === 0
                    ? t("inbox.searching")
                    : list.conversations.length === 1 && !list.hasMore
                      ? t("inbox.searchResultsSingle")
                      : t("inbox.searchResultsCount").replace(
                          "{count}",
                          `${list.conversations.length}${list.hasMore ? "+" : ""}`,
                        )}
                </span>
                {searchLoading && list.conversations.length > 0 && (
                  <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground/80">
                    <Loader2 className="size-3 animate-spin" aria-hidden />
                    {t("inbox.searching")}
                  </span>
                )}
              </div>
            )}
            {!list ? (
              <InboxListSkeleton label={t("inbox.loading")} />
            ) : list.conversations.length === 0 ? (
              searchLoading && q.trim() ? (
                <InboxListSkeleton label={t("inbox.searching")} />
              ) : (
                <div className="flex min-h-56 flex-col items-center justify-center gap-2 p-6 text-center text-sm text-muted-foreground">
                  <MessageCircle className="size-8 opacity-40" />
                  <p>{q ? t("inbox.noSearchResults") : sendOnly ? t("inbox.sendOnlyEmpty") : t("inbox.empty")}</p>
                  {q && <Button variant="ghost" size="sm" onClick={() => setQ("")}>{t("inbox.searchClear")}</Button>}
                </div>
              )
            ) : (
              list.conversations.map((conversation, index) => {
                const isSelected = selected === conversation.id;
                const nextSelected = list.conversations[index + 1]?.id === selected;
                const isLast = index === list.conversations.length - 1;
                return (
                  <ConversationRow
                    key={conversation.id}
                    conversation={conversation}
                    selected={isSelected}
                    highlighted={keyboardIndex === index}
                    showDivider={!isSelected && !nextSelected && !isLast}
                    searchQuery={q}
                    locale={locale}
                    lazyAvatar={index >= 10}
                    onSelect={selectConversation}
                    onPrefetch={prefetchThread}
                  />
                );
              })
            )}
            {list?.hasMore && (
              <Button
                variant="ghost"
                className="w-full"
                disabled={moreLoading}
                onClick={async () => {
                  const trimmed = q.trim();
                  if (moreLoadingRef.current || (!trimmed && !list.nextCursor)) return;
                  moreLoadingRef.current = true;
                  setMoreLoading(true);
                  const request = listRequest.current;
                  try {
                    const cursorParams = !trimmed && list.nextCursor
                      ? `&cursorAt=${encodeURIComponent(list.nextCursor.lastMessageAt)}&cursorId=${encodeURIComponent(list.nextCursor.id)}`
                      : "";
                    const more = await api<List>(`conversations?q=${encodeURIComponent(trimmed)}&unread=${unread ? "1" : "0"}&needsHuman=${aiFilter === "needsHuman" ? "1" : "0"}&assigned=${aiFilter === "mine" || aiFilter === "unassigned" || aiFilter === "notOnWhatsApp" ? aiFilter : ""}&offset=${(trimmed || aiFilter !== "all") ? list.conversations.length : 0}${cursorParams}`);
                    if (!isCurrentInboxRequest(request, listRequest.current)) return;
                    rememberConversations(more.conversations);
                    setList((current) => {
                      if (!current) return current;
                      const next = appendInboxPage(current, more);
                      writeInboxList(draftScope, trimmed, unread, next, aiFilter);
                      return next;
                    });
                  } catch (e) {
                    toast.error(e instanceof Error ? e.message : t("inbox.error"));
                  } finally {
                    moreLoadingRef.current = false;
                    setMoreLoading(false);
                  }
                }}
              >
                {moreLoading ? t("inbox.loading") : t("inbox.more")}
              </Button>
            )}
          </div>
        </aside>
        <section
          className={cn(
            "whatsapp-inbox-thread relative min-w-0 flex-1 flex-col md:overflow-hidden md:rounded-3xl md:bg-card",
            selected ? "whatsapp-inbox-thread--selected" : "whatsapp-inbox-thread--empty",
          )}
        >
          {active || selected ? (
            <>
              <header className="absolute inset-x-0 top-0 z-20 flex min-h-16 items-center gap-2 border-b border-border/40 bg-card/72 px-3 backdrop-blur-xl backdrop-saturate-150">
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-11 rounded-full md:hidden"
                  aria-label={t("inbox.back")}
                  onClick={() => selectConversation(null)}
                >
                  <ArrowLeft className="size-4" />
                </Button>
                <ReplyWindowAvatarRing lastInboundAt={active?.lastInboundAt ?? null} enabled={canFree}>
                  <WhatsAppContactAvatar
                    seed={active?.recipient || active?.id || selected || "loading"}
                    label={active ? conversationDisplayName(active) : t("inbox.loading")}
                    size={40}
                    className="size-10"
                  />
                </ReplyWindowAvatarRing>
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 items-center gap-2">
                    <p className="min-w-0 truncate text-sm font-bold">
                      {active ? conversationDisplayName(active) : t("inbox.loading")}
                    </p>
                    {active?.notOnWhatsAppAt && <NotOnWhatsAppBadge />}
                    {active?.needsHuman && <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-500/10 px-2.5 py-0.5 text-[10px] font-semibold whitespace-nowrap text-amber-800 dark:text-amber-200"><span className="size-1.5 rounded-full bg-amber-500" aria-hidden />{t("inbox.needsHumanFilter")}</span>}
                  </div>
                  {active ? (
                    <ReplyWindowMeter lastInboundAt={active.lastInboundAt ?? null} enabled={canFree} />
                  ) : (
                    <p className="text-xs text-muted-foreground">{t("inbox.loading")}</p>
                  )}
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  className={cn("size-11 shrink-0 rounded-full transition-colors", context && "bg-[var(--color-violet-soft)] text-[var(--color-ink-solid)] hover:bg-[var(--color-violet-soft)]")}
                  aria-label={t("inbox.details")}
                  aria-pressed={context}
                  title={t("inbox.details")}
                  onClick={() => setContext(!context)}
                >
                  <Info className="size-4" />
                </Button>
              </header>
              <div
                ref={scroll}
                aria-busy={threadLoading}
                onScroll={() => {
                  const el = scroll.current;
                  if (!el) return;
                  const wasAtBottom = bottom.current;
                  bottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
                  if (bottom.current !== wasAtBottom) {
                    window.dispatchEvent(new CustomEvent("whatsapp-inbox:chat", {
                      detail: { conversationId: selected, atLatest: bottom.current },
                    }));
                  }
                  if (bottom.current) {
                    setNewSinceBottom(0);
                    const lastSeq = thread?.messages.at(-1)?.seq ?? 0;
                    if (!wasAtBottom && document.visibilityState === "visible" && document.hasFocus() && selected && lastSeq > (readSequence.current[selected] ?? 0)) {
                      readSequence.current[selected] = lastSeq;
                      void api("read", { conversationId: selected, seq: lastSeq }).catch(() => { readSequence.current[selected!] = 0; });
                    }
                  }
                }}
                className={cn("whatsapp-inbox-messages scrollbar-hide relative min-h-0 flex-1 overflow-y-auto overscroll-y-contain touch-pan-y px-3 pt-20 pb-22 md:px-5 md:pt-21 md:pb-24", (showHandoffCard || templateOnly) && "pb-32 md:pb-36")}
                style={composerHeight > 0 ? { paddingBottom: composerHeight + 16 } : undefined}
              >
                {thread ? (
                  <>
                {thread.hasMore && (
                  <Button
                    variant="ghost"
                    className="mb-3 min-h-11 w-full"
                    disabled={loadingOlder}
                    onClick={async () => {
                      if (!selected || loadingOlder) return;
                      const conversationId = selected;
                      const expectedRequest = threadRequest.current;
                      const el = scroll.current;
                      const height = el?.scrollHeight ?? 0;
                      olderController.current?.abort();
                      const controller = new AbortController();
                      olderController.current = controller;
                      setLoadingOlder(true);
                      try {
                        const older = await api<Thread>(`conversations/${conversationId}?before=${thread.messages[0]?.seq}`, undefined, controller.signal);
                        if (!isCurrentInboxRequest(expectedRequest, threadRequest.current, controller.signal) || currentSelection.current !== conversationId) return;
                        setThread((current) => {
                          if (current?.conversation.id !== conversationId) return current;
                          const next = {
                            ...current,
                            messages: [...older.messages.filter((message) => message.seq < (current.messages[0]?.seq ?? Number.MAX_SAFE_INTEGER)), ...current.messages],
                            attachments: { ...older.attachments, ...current.attachments },
                            hasMore: older.hasMore,
                          };
                          writeInboxThread(draftScope, conversationId, next);
                          return next;
                        });
                        requestAnimationFrame(() => {
                          if (el) el.scrollTop += el.scrollHeight - height;
                        });
                      } catch (e) {
                        if (!controller.signal.aborted) toast.error(e instanceof Error ? e.message : t("inbox.error"));
                      } finally {
                        if (olderController.current === controller) setLoadingOlder(false);
                      }
                    }}
                  >
                    {loadingOlder ? t("inbox.loading") : t("inbox.earlier")}
                  </Button>
                )}
                <MessageHistory
                  thread={thread}
                  activeName={active?.profileName}
                  locale={locale}
                  dir={dir}
                  previewMode={previewMode}
                  openReceivables={selected ? (openReceivablesByConv[selected] ?? (previewMode ? getPreviewOpenReceivables(selected) : EMPTY_RECEIVABLES)) : EMPTY_RECEIVABLES}
                  receivablesLoading={receivablesLoading}
                  canConfirmPayment={canConfirmPayment}
                  needsHumanOrPaused={Boolean(active?.needsHuman || active?.aiMode === "paused")}
                  onConfirmPaymentReceipt={confirmPaymentReceipt}
                  onDismissPaymentReceipt={dismissPaymentReceipt}
                  transcribingMessageIds={transcribingMessageIds}
                  onTranscribeVoice={transcribeVoiceMessage}
                  extractingPaymentIds={extractingPaymentIds}
                  onExtractPayment={extractPaymentFromMessage}
                  onPreviewAttachment={setPreviewAttachmentId}
                  onReply={setReply}
                  touchStartRef={touchStart}
                />
                {newSinceBottom > 0 && (
                  <Button
                    className="sticky bottom-22 left-1/2 z-10 mx-auto flex min-h-11 -translate-x-1/2 rounded-full bg-card/90 px-4 text-foreground shadow-md backdrop-blur-md hover:bg-card md:bottom-24"
                    style={composerHeight > 0 ? { bottom: composerHeight + 8 } : undefined}
                    variant="outline"
                    onClick={() => {
                      bottom.current = true;
                      setNewSinceBottom(0);
                      if (scroll.current) scroll.current.scrollTop = scroll.current.scrollHeight;
                    }}
                  >
                    {newSinceBottom} {t("inbox.scrollLatest")}
                  </Button>
                )}
                  </>
                ) : (
                  <InboxConversationSkeleton label={t("inbox.loading")} />
                )}
              </div>
              <div ref={composerRef} className={cn("absolute inset-x-0 bottom-0 z-20 border-t border-border/40 bg-card/72 px-2 pt-1.5 pb-[max(8px,env(safe-area-inset-bottom))] backdrop-blur-xl backdrop-saturate-150 md:px-3 md:py-2", (showHandoffCard || templateOnly) && "rounded-t-3xl border-t-0 bg-card/80 px-2 pt-2 shadow-[0_-1px_0_0_var(--color-border)] md:px-2 md:pt-2 md:pb-2")}>
                {showHandoffCard && (
                  <div className={templateOnly ? undefined : "mb-2"}>
                  <HandoffAssistCard
                    brief={currentBriefEntry?.brief ?? null}
                    loading={handoffLoading}
                    error={handoffError}
                    aiResumed={Boolean(active && !active.needsHuman)}
                    onRefresh={() => void refreshHandoffBrief()}
                    onSelectSuggestion={applySuggestedReply}
                    onSelectTemplate={(tpl) => void openSuggestedTemplate(tpl)}
                    templateOnly={templateOnly}
                    fillsComposer={canFree}
                    templateBusy={busy}
                    onChooseTemplate={() => void openTemplates()}
                  />
                  </div>
                )}
                {reply && (
                  <div className="mb-1.5 flex min-h-10 items-center justify-between gap-2 rounded-lg border-s-2 border-[var(--color-forest)] bg-muted px-3 py-1 text-xs">
                    <p className="min-w-0 flex-1 truncate"><span className="block font-semibold text-[var(--color-forest)]">{t("inbox.replyingTo")} {reply.direction === "outbound" ? t("inbox.you") : active?.profileName}</span>{reply.payload.text ?? reply.payload.type}</p>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => setReply(null)}
                      aria-label={t("inbox.cancel")}
                    >
                      <X className="size-3" />
                    </Button>
                  </div>
                )}
                {active && list && !canFree && !templateOnly && !sendOnly && (
                  <div role="status" className="mb-1 flex min-h-5 items-center gap-1.5 px-1 text-[11px] leading-4 text-muted-foreground">
                    <Info className="size-3.5 shrink-0" aria-hidden />
                    <span className="min-w-0">{previewMode ? t("inbox.previewSendDisabled") : !list?.ready || !list.verified ? t("inbox.connectionRequired") : !list.canSend ? t("inbox.permissionRequired") : t("inbox.windowClosed")}</span>
                  </div>
                )}
                {file && (
                  <div className="mb-1.5 flex min-h-11 items-center justify-between gap-2 rounded-xl bg-muted px-3 text-xs">
                    {filePreview && <Image src={filePreview} alt="" width={40} height={40} unoptimized className="size-10 shrink-0 rounded-lg object-cover" />}
                    <span className="min-w-0 flex-1 truncate"><span className="block font-medium">{file.name}</span><span className="text-muted-foreground">{uploadProgress === null ? `${(file.size / 1024).toLocaleString("en-US", { maximumFractionDigits: 0 })} KB · ${t("inbox.fileReady")}` : t("inbox.uploadProgress", { progress: uploadProgress })}</span></span>
                    <button className="flex size-10 shrink-0 items-center justify-center" type="button"
                      disabled={busy}
                      aria-label={t("inbox.cancel")}
                      onClick={() => setFile(null)}
                    >
                      <X className="size-4" />
                    </button>
                  </div>
                )}
                <input
                  ref={uploadInput}
                  type="file"
                  accept={[...allowedMimes].join(",")}
                  className="hidden"
                  onChange={(e) => {
                    const selectedFile = e.target.files?.[0] ?? null;
                    if (selectedFile && (!allowedMimes.has(selectedFile.type) || selectedFile.size > mediaLimit(selectedFile.type))) toast.error(t("inbox.invalidFile"));
                    else setFile(selectedFile);
                    e.target.value = "";
                  }}
                />
                {templateOnly && !showHandoffCard && (
                  <div className="flex min-w-0 items-center gap-2 rounded-2xl border border-border bg-muted/40 p-2">
                    <span
                      role="img"
                      aria-label={t("inbox.windowClosed")}
                      title={t("inbox.windowClosed")}
                      className="grid size-11 shrink-0 place-items-center rounded-lg border border-border bg-card/80 text-muted-foreground"
                    >
                      <Lock className="size-4" aria-hidden />
                    </span>
                    <Button
                      type="button"
                      disabled={busy}
                      aria-label={t("inbox.chooseReply")}
                      onClick={() => void openTemplates()}
                      className="h-11 min-w-0 flex-1 justify-start gap-2.5 rounded-lg bg-[var(--color-forest)] px-3 text-sm font-semibold text-white shadow-sm hover:bg-[var(--color-forest)]/90"
                    >
                      <FileText className="size-4 shrink-0" aria-hidden />
                      <span className="min-w-0 truncate">{t("inbox.chooseReply")}</span>
                      <ChevronRight className="ms-auto size-4 shrink-0 opacity-85 rtl:rotate-180" aria-hidden />
                    </Button>
                  </div>
                )}
                {sendOnly && list?.canSend && (
                  <Button
                    type="button"
                    disabled={busy}
                    onClick={() => void openTemplates()}
                    className="h-11 w-full justify-start gap-2.5 rounded-2xl bg-[var(--color-forest)] px-3 text-sm font-semibold text-white shadow-sm hover:bg-[var(--color-forest)]/90"
                  >
                    <FileText className="size-4 shrink-0" aria-hidden />
                    <span className="min-w-0 truncate">{t("inbox.chooseApologyTemplate")}</span>
                    <ChevronRight className="ms-auto size-4 shrink-0 opacity-85 rtl:rotate-180" aria-hidden />
                  </Button>
                )}
                {!templateOnly && !sendOnly && <div className="flex min-w-0 items-end gap-1 rounded-[22px] border border-border/60 bg-background/80 p-1 focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/20">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-11 shrink-0 rounded-full"
                    disabled={!canFree || busy}
                    aria-label={t("inbox.attach")}
                    title={t("inbox.attach")}
                    onClick={() => uploadInput.current?.click()}
                  >
                    <Paperclip className="size-4" aria-hidden />
                  </Button>
                  <textarea
                    ref={composerInput}
                    dir="auto"
                    value={draft}
                    disabled={!canFree || uploading}
                    onChange={(e) => setDrafts((current) => ({ ...current, [selected!]: e.target.value }))}
                    onKeyDown={(e) => {
                      if (
                        e.key === "Enter" &&
                        !e.shiftKey &&
                        !e.nativeEvent.isComposing &&
                        canFree &&
                        !busy
                      ) {
                        e.preventDefault();
                        void sendDraft();
                      }
                    }}
                    maxLength={file ? 1024 : 4096}
                    placeholder={t("inbox.write")}
                    rows={1}
                    onInput={(e) => {
                      const field = e.currentTarget;
                      field.style.height = "auto";
                      field.style.height = `${Math.min(field.scrollHeight, 128)}px`;
                    }}
                    className="max-h-32 min-h-11 min-w-0 flex-1 resize-none border-0 bg-transparent px-1 py-2.5 text-base leading-5 outline-none placeholder:text-muted-foreground focus-visible:ring-0 disabled:cursor-not-allowed disabled:opacity-60 max-md:h-11 max-md:max-h-11 max-md:overflow-hidden md:text-sm"
                    aria-label={t("inbox.write")}
                  />
                  <Button
                    type="button"
                    variant={canFree ? "ghost" : "outline"}
                    className={cn("min-h-11 shrink-0 gap-1.5 rounded-full px-2.5 text-xs max-md:size-11 max-md:gap-0 max-md:px-0", !canFree && "border-[var(--color-forest)]/30 bg-[var(--color-forest)]/5 text-[var(--color-forest)]")}
                    disabled={!writable || busy}
                    aria-label={t("inbox.templates")}
                    onClick={() => void openTemplates()}
                  >
                    <FileText className="size-4" aria-hidden />
                    <span className="max-md:hidden">{t("inbox.templates")}</span>
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    className="size-11 shrink-0 rounded-full bg-[var(--color-forest)] text-white hover:bg-[var(--color-forest)]/90"
                    disabled={!canFree || busy || (!draft.trim() && !file)}
                    aria-label={busy ? t("inbox.sending") : t("inbox.send")}
                    title={busy ? t("inbox.sending") : t("inbox.send")}
                    onClick={() => void sendDraft()}
                  >
                    {busy ? (
                      <Loader2 className="size-4 animate-spin" aria-hidden />
                    ) : (
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        xmlns="http://www.w3.org/2000/svg"
                        className="size-[22px] translate-x-[1px] rtl:-translate-x-[1px] rtl:rotate-180"
                        aria-hidden="true"
                      >
                        <path
                          d="M18.0693 8.50867L9.50929 4.22867C3.75929 1.34867 1.39929 3.70867 4.27929 9.45867L5.14929 11.1987C5.39929 11.7087 5.39929 12.2987 5.14929 12.8087L4.27929 14.5387C1.39929 20.2887 3.74929 22.6487 9.50929 19.7687L18.0693 15.4887C21.9093 13.5687 21.9093 10.4287 18.0693 8.50867ZM14.8393 12.7487H9.43929C9.02929 12.7487 8.68929 12.4087 8.68929 11.9987C8.68929 11.5887 9.02929 11.2487 9.43929 11.2487H14.8393C15.2493 11.2487 15.5893 11.5887 15.5893 11.9987C15.5893 12.4087 15.2493 12.7487 14.8393 12.7487Z"
                          fill="currentColor"
                        />
                      </svg>
                    )}
                  </Button>
                </div>}
              </div>
            </>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 text-muted-foreground">
              <WhatsAppMonoIcon className="size-10 opacity-40" />
              <p className="text-sm">{t("inbox.select")}</p>
            </div>
          )}
        </section>
        {context && active && isXl && (
          <aside className="whatsapp-inbox-details w-[300px] shrink-0 overflow-y-auto border-s md:rounded-3xl md:border-s-0 md:bg-card">
            {contactPanel}
          </aside>
        )}
      </div>
      {context && active && !isXl && (
        <ContactDetailsDialog
          conversation={active}
          party={thread?.party}
          aiAudit={aiAudit}
          aiAuditLoading={aiAuditLoading}
          assignees={assignees}
          assigneeName={activeAssignee}
          canAssign={canAssign}
          writable={writable}
          busy={aiActionBusy}
          previewMode={previewMode || sendOnly}
          locale={locale}
          dir={dir}
          t={t}
          onAction={updateConversationState}
          onClose={() => setContext(false)}
        />
      )}
      {newOpen && <NewConversationDialog open={newOpen} busy={busy} contacts={contacts} contactsLoading={contactsLoading} onClose={() => setNewOpen(false)} onOpen={startConversation} />}
      {picker && <TemplateDialog
        open={picker}
        freeForm={canFree && freeFormConversionAllowed(active?.lastInboundAt ?? null)}
        apologiesOnly={sendOnly}
        loading={templateLoading}
        busy={busy}
        templates={templates}
        variableDefaults={templateDefaults}
        template={template}
        onTemplateChange={setTemplate}
        error={templateError}
        onErrorChange={setTemplateError}
        values={values}
        onValuesChange={setValues}
        headerFile={headerFile}
        onHeaderFileChange={setHeaderFile}
        headerFilePreview={headerFilePreview}
        uploadProgress={uploadProgress}
        onClose={() => setPicker(false)}
        onSend={sendTemplate}
      />}
      {activePreviewIndex >= 0 && (
        <AttachmentPreviewModal
          open
          items={threadAttachmentItems}
          activeIndex={activePreviewIndex}
          dir={dir}
          locale={locale}
          previewMode={previewMode}
          onOpenChange={(open) => {
            if (!open) setPreviewAttachmentId(null);
          }}
          onSelectIndex={(index) => {
            const next = threadAttachmentItems[index];
            if (next) setPreviewAttachmentId(next.id);
          }}
          onRetry={retryPreviewAttachment}
        />
      )}
    </div>
  );
}
function messageDateFormatter(locale: string) {
  const key = locale === "ur-ar" ? "ur-PK-u-nu-latn" : "en-GB";
  let formatter = messageDateFormatters.get(key);
  if (!formatter) { formatter = new Intl.DateTimeFormat(key); messageDateFormatters.set(key, formatter); }
  return formatter;
}
function messageTimeFormatter(locale: string) {
  const key = locale === "ur-ar" ? "ur-PK-u-nu-latn" : "en-GB";
  let formatter = messageTimeFormatters.get(key);
  if (!formatter) { formatter = new Intl.DateTimeFormat(key, { hour: "2-digit", minute: "2-digit" }); messageTimeFormatters.set(key, formatter); }
  return formatter;
}

const MessageHistory = memo(function MessageHistory({
  thread,
  activeName,
  locale,
  dir,
  previewMode,
  openReceivables,
  receivablesLoading,
  canConfirmPayment,
  needsHumanOrPaused,
  onConfirmPaymentReceipt,
  onDismissPaymentReceipt,
  transcribingMessageIds,
  onTranscribeVoice,
  extractingPaymentIds,
  onExtractPayment,
  onPreviewAttachment,
  onReply,
  touchStartRef,
}: {
  thread: Thread;
  activeName?: string;
  locale: string;
  dir: string;
  previewMode: boolean;
  openReceivables: OpenReceivableOption[];
  receivablesLoading: boolean;
  canConfirmPayment: boolean;
  needsHumanOrPaused: boolean;
  onConfirmPaymentReceipt: (input: {
    receiptId: string;
    receivableId?: string;
    amount?: number;
    allocations?: Array<{ receivableId: string; amount: number }>;
    customReplyText?: string;
    language?: "en" | "ur" | "ur-ar";
    resumeAi: boolean;
  }) => Promise<void>;
  onDismissPaymentReceipt: (receiptId: string) => Promise<void>;
  transcribingMessageIds: Record<string, boolean>;
  onTranscribeVoice: (messageId: string, force?: boolean) => Promise<void>;
  extractingPaymentIds: Record<string, boolean>;
  onExtractPayment: (messageId: string, force?: boolean) => Promise<void>;
  onPreviewAttachment: (attachmentId: string) => void;
  onReply: (message: InboxMessage) => void;
  touchStartRef: React.MutableRefObject<{ x: number; y: number } | null>;
}) {
  const byProviderId = useMemo(() => new Map(thread.messages.filter((message) => message.providerMessageId).map((message) => [message.providerMessageId!, message])), [thread.messages]);
  const receiptsByMessageId = useMemo(
    () => new Map((thread.paymentReceipts ?? []).map((receipt) => [receipt.messageId, receipt])),
    [thread.paymentReceipts],
  );
  return <>
    {thread.messages.map((message, index) => {
      const previous = thread.messages[index - 1];
      const dayChanged = !previous || previous.createdAt.slice(0, 10) !== message.createdAt.slice(0, 10);
      const replyMessage = message.payload.replyTo ? byProviderId.get(message.payload.replyTo) : undefined;
      return <MessageBubble
        key={message.id}
        message={message}
        replyMessage={replyMessage}
        dayChanged={dayChanged}
        activeName={activeName}
        locale={locale}
        dir={dir}
        previewMode={previewMode}
        attachment={message.payload.attachmentId ? thread.attachments?.[message.payload.attachmentId] : undefined}
        paymentReceipt={receiptsByMessageId.get(message.id)}
        openReceivables={openReceivables}
        receivablesLoading={receivablesLoading}
        canConfirmPayment={canConfirmPayment}
        needsHumanOrPaused={needsHumanOrPaused}
        onConfirmPaymentReceipt={onConfirmPaymentReceipt}
        onDismissPaymentReceipt={onDismissPaymentReceipt}
        transcribingVoice={Boolean(transcribingMessageIds[message.id])}
        onTranscribeVoice={onTranscribeVoice}
        extractingPayment={Boolean(extractingPaymentIds[message.id])}
        onExtractPayment={onExtractPayment}
        onPreviewAttachment={onPreviewAttachment}
        onReply={onReply}
        touchStartRef={touchStartRef}
      />;
    })}
  </>;
});

const MessageBubble = memo(function MessageBubble({
  message: m,
  replyMessage,
  dayChanged,
  activeName,
  locale,
  dir,
  previewMode,
  attachment,
  paymentReceipt,
  openReceivables,
  receivablesLoading,
  canConfirmPayment,
  needsHumanOrPaused,
  onConfirmPaymentReceipt,
  onDismissPaymentReceipt,
  transcribingVoice,
  onTranscribeVoice,
  extractingPayment,
  onExtractPayment,
  onPreviewAttachment,
  onReply,
  touchStartRef,
}: {
  message: InboxMessage;
  replyMessage?: InboxMessage;
  dayChanged: boolean;
  activeName?: string;
  locale: string;
  dir: string;
  previewMode: boolean;
  attachment?: InboxAttachmentSnapshot;
  paymentReceipt?: InboxPaymentReceiptSnapshot;
  openReceivables: OpenReceivableOption[];
  receivablesLoading: boolean;
  canConfirmPayment: boolean;
  needsHumanOrPaused: boolean;
  onConfirmPaymentReceipt: (input: {
    receiptId: string;
    receivableId?: string;
    amount?: number;
    allocations?: Array<{ receivableId: string; amount: number }>;
    customReplyText?: string;
    language?: "en" | "ur" | "ur-ar";
    resumeAi: boolean;
  }) => Promise<void>;
  onDismissPaymentReceipt: (receiptId: string) => Promise<void>;
  transcribingVoice: boolean;
  onTranscribeVoice: (messageId: string, force?: boolean) => Promise<void>;
  extractingPayment: boolean;
  onExtractPayment: (messageId: string, force?: boolean) => Promise<void>;
  onPreviewAttachment: (attachmentId: string) => void;
  onReply: (message: InboxMessage) => void;
  touchStartRef: React.MutableRefObject<{ x: number; y: number } | null>;
}) {
  const { t } = useI18n();
  const reactions = summarizeReactions(m.payload.reactions);
  const bodyText = normalizeWhatsAppBody(m.payload.text ?? m.payload.caption ?? "");
  const effectivePaymentProof = m.payload.paymentProof ?? (paymentReceipt
    ? {
        receiptId: paymentReceipt.id,
        status: paymentReceipt.status,
        amount: paymentReceipt.amount,
        currency: paymentReceipt.currency,
        bankName: paymentReceipt.bankName,
        transactionRef: paymentReceipt.transactionRef,
        transactionStatus: paymentReceipt.transactionStatus,
        confidence: paymentReceipt.confidence,
        matchedReceivableId: paymentReceipt.matchedReceivableId,
        matchedInvoiceNo: paymentReceipt.matchedInvoiceNo,
        paymentId: paymentReceipt.paymentId,
        paymentKind: paymentReceipt.paymentKind,
        remainingAfter: paymentReceipt.remainingAfter,
        guardrailReasons: paymentReceipt.guardrailReasons,
      }
    : undefined);
  return <div className={reactions.length ? "pb-3" : undefined}>
    {dayChanged && <div className="my-4 text-center text-[11px] text-muted-foreground">{messageDateFormatter(locale).format(new Date(m.createdAt))}</div>}
    <div className={cn("group mb-2 flex", m.direction === "outbound" ? "justify-end" : "justify-start")}>
      <div
        onTouchStart={(event) => { touchStartRef.current = { x: event.touches[0].clientX, y: event.touches[0].clientY }; }}
        onTouchEnd={(event) => {
          const start = touchStartRef.current;
          touchStartRef.current = null;
          if (!start || !m.providerMessageId) return;
          const dx = event.changedTouches[0].clientX - start.x;
          const dy = event.changedTouches[0].clientY - start.y;
          if ((dir === "rtl" ? dx < -72 : dx > 72) && Math.abs(dx) > Math.abs(dy) * 1.35) onReply(m);
        }}
        className={cn("relative rounded-[18px] shadow-[0_1px_1px_rgb(0_0_0_/_8%)]", m.payload.attachmentId ? "w-fit max-w-[min(88%,28rem)] p-2 md:max-w-[min(78%,28rem)]" : "max-w-[88%] px-2.5 py-1.5 md:max-w-[78%]", m.direction === "outbound" ? "bg-[color-mix(in_oklab,var(--color-forest)_12%,var(--card))]" : "bg-card")}
      >
        {m.payload.replyTo && <div className="mb-2 rounded-md border-s-2 border-[var(--color-forest)] bg-muted/50 py-1 ps-2 pe-1 text-xs text-muted-foreground">
          <span className="mb-0.5 block text-[10px] font-semibold text-[var(--color-forest)]">{t("inbox.replyingTo")} {replyMessage?.direction === "outbound" ? t("inbox.you") : activeName}</span>
          <span className="line-clamp-2">{replyMessage?.payload.text ? renderWhatsAppText(replyMessage.payload.text) : t("inbox.earlierMessage")}</span>
        </div>}
        {m.payload.template && <p className="mb-1 text-[10px] text-muted-foreground">{getInboxTemplateLabel(m.payload.template.name, t)}</p>}
        {m.payload.attachmentId && <Media id={m.payload.attachmentId} type={m.payload.type} label={t("inbox.download")} previewMode={previewMode} attachment={attachment} onPreview={onPreviewAttachment} />}
        {(m.payload.type === "audio" || m.payload.type === "voice") && m.payload.transcript ? (
          <div className="mt-1.5 rounded-xl border border-border/60 bg-muted/45 px-2.5 py-2 text-xs">
            <div className="mb-1 flex items-center justify-between gap-2">
              <span className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                <Mic className="size-3 shrink-0" aria-hidden />
                {t("inbox.voiceTranscript")}
              </span>
              {m.payload.attachmentId && !previewMode && (
                <button
                  type="button"
                  disabled={transcribingVoice}
                  onClick={() => void onTranscribeVoice(m.id, true)}
                  title={t("inbox.transcribeVoice")}
                  aria-label={t("inbox.transcribeVoice")}
                  className="inline-flex size-6 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50"
                >
                  {transcribingVoice ? (
                    <Loader2 className="size-3 animate-spin" aria-hidden />
                  ) : (
                    <RefreshCw className="size-3" aria-hidden />
                  )}
                </button>
              )}
            </div>
            <p dir="auto" className="whitespace-pre-wrap break-words leading-relaxed text-foreground">
              {m.payload.transcript}
            </p>
          </div>
        ) : (m.payload.type === "audio" || m.payload.type === "voice") && m.payload.attachmentId && !previewMode ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={transcribingVoice}
            onClick={() => void onTranscribeVoice(m.id)}
            className="mt-1.5 min-h-9 w-full justify-center gap-1.5 rounded-xl bg-background/80 text-xs font-medium"
          >
            {transcribingVoice ? (
              <>
                <Loader2 className="size-3.5 animate-spin" aria-hidden />
                {t("inbox.transcribingVoice")}
              </>
            ) : (
              <>
                <Mic className="size-3.5 text-[var(--color-forest)]" aria-hidden />
                {t("inbox.transcribeVoice")}
              </>
            )}
          </Button>
        ) : null}
        {bodyText && <p dir="auto" className="whitespace-pre-wrap break-words text-sm leading-5">{renderWhatsAppText(bodyText)}</p>}
        {effectivePaymentProof ? (
          <PaymentProofCard
            proof={effectivePaymentProof}
            receipt={paymentReceipt}
            openReceivables={openReceivables}
            receivablesLoading={receivablesLoading}
            canConfirmPayment={canConfirmPayment}
            needsHumanOrPaused={needsHumanOrPaused}
            previewMode={previewMode}
            rescanning={extractingPayment}
            onRescan={() => void onExtractPayment(m.id, true)}
            onConfirm={onConfirmPaymentReceipt}
            onDismiss={onDismissPaymentReceipt}
          />
        ) : m.direction === "inbound" && m.payload.type === "image" && m.payload.attachmentId && !previewMode ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={extractingPayment}
            onClick={() => void onExtractPayment(m.id)}
            className="mt-1.5 min-h-9 w-full justify-center gap-1.5 rounded-xl bg-background/80 text-xs font-medium"
          >
            {extractingPayment ? (
              <>
                <Loader2 className="size-3.5 animate-spin" aria-hidden />
                {t("inbox.extractingPayment")}
              </>
            ) : (
              <>
                <ReceiptText className="size-3.5 text-[var(--color-forest)]" aria-hidden />
                {t("inbox.extractPayment")}
              </>
            )}
          </Button>
        ) : null}
        <div className="-mb-1 mt-0.5 flex h-4 items-center justify-end gap-1 text-[11px] leading-none text-muted-foreground">
          <time>{messageTimeFormatter(locale).format(new Date(m.createdAt))}</time>
          {m.direction === "outbound" && (m.status === "sending" ? <RefreshCw aria-label={t("inbox.sending")} className="size-3 animate-spin" /> : m.status === "read" ? <CheckCheck aria-label={t("inbox.read")} className="size-3 text-sky-500" /> : m.status === "delivered" ? <CheckCheck aria-label={t("inbox.delivered")} className="size-3" /> : m.status === "sent" ? <Check aria-label={t("inbox.sent")} className="size-3" /> : null)}
          {["failed", "unconfirmed", "sending"].includes(m.status) && <span>{t(m.status === "sending" ? "inbox.sending" : m.status === "failed" ? "inbox.failed" : "inbox.unconfirmed")}</span>}
          {m.providerMessageId && <DropdownMenu>
            <DropdownMenuTrigger render={<Button type="button" variant="ghost" size="icon" className="relative -my-1 -me-1 ms-0.5 size-6 rounded-full before:absolute before:-inset-2 before:content-['']" aria-label={t("inbox.messageActions")} />}><MoreHorizontal className="size-3.5" aria-hidden /></DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-40 [&_[role=menuitem]]:min-h-11">
              <DropdownMenuItem onClick={() => onReply(m)}><Reply className="size-4" />{t("inbox.reply")}</DropdownMenuItem>
              {(m.payload.text || m.payload.caption) && <DropdownMenuItem onClick={() => { void navigator.clipboard.writeText(m.payload.text ?? m.payload.caption ?? "").then(() => toast.success(t("inbox.copied"))).catch(() => toast.error(t("inbox.error"))); }}><Copy className="size-4" />{t("inbox.copyMessage")}</DropdownMenuItem>}
            </DropdownMenuContent>
          </DropdownMenu>}
        </div>
        {m.error && <p className="mt-1 text-xs text-destructive">{m.error}</p>}
        {reactions.length > 0 && <div className={cn("absolute -bottom-3 flex items-center gap-0.5 rounded-full border border-[var(--color-border-subtle)] bg-card px-1.5 py-0.5 text-sm leading-none shadow-sm", m.direction === "outbound" ? "end-3" : "start-3")} aria-label={t("inbox.reactions")}>
          {reactions.map(({ emoji, count }) => <span key={emoji} className="inline-flex items-center gap-0.5">{emoji}{count > 1 && <span className="text-[10px] text-muted-foreground">{count}</span>}</span>)}
        </div>}
      </div>
    </div>
  </div>;
});

const Media = memo(function Media({
  id,
  type,
  label,
  previewMode = false,
  attachment,
  onPreview,
}: {
  id: string;
  type: string;
  label: string;
  previewMode?: boolean;
  attachment?: { id: string; mime: string; filename: string; state: string; url?: string };
  onPreview: (attachmentId: string) => void;
}) {
  const { t } = useI18n();
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);
  const [useAuthorizedFallback, setUseAuthorizedFallback] = useState(!attachment?.url);
  const prevAttachmentStateRef = useRef(attachment?.state);
  useEffect(() => {
    setFailed(false);
    setUseAuthorizedFallback(!attachment?.url);
  }, [attachment?.url, id]);
  useEffect(() => {
    if (prevAttachmentStateRef.current !== "ready" && attachment?.state === "ready") {
      setFailed(false);
      setVersion((current) => current + 1);
    }
    prevAttachmentStateRef.current = attachment?.state;
  }, [attachment?.state]);
  // Audio/video need a src that never changes while playing: a rotating signed
  // URL reloads the element (restarting playback) and expires mid-stream. The
  // same-origin route streams with Range support, so it is used for both.
  const streamed = type === "audio" || type === "voice" || type === "video";
  const isPreviewStub = Boolean(previewMode && id.startsWith("preview:"));
  const url = isPreviewStub
    ? "#preview-attachment"
    : !streamed && attachment?.state === "ready" && attachment.url && !useAuthorizedFallback
      ? attachment.url
      : `/api/whatsapp/inbox/media/${id}?v=${version}`;
  const downloadUrl = isPreviewStub
    ? "#preview-attachment"
    : `/api/whatsapp/inbox/media/${id}?download=1`;
  const descriptor = useMemo(
    () =>
      describeInboxAttachment({
        type,
        mime: attachment?.mime,
        filename: attachment?.filename,
      }),
    [type, attachment?.mime, attachment?.filename],
  );
  const displayName = attachment?.filename?.trim() || t("inbox.viewAttachment");
  const isAudio = type === "audio" || type === "voice";
  return (
    <div className="mb-1.5 flex w-fit max-w-full flex-col gap-1.5">
      {type === "image" ? (
        <button
          type="button"
          onClick={() => onPreview(id)}
          aria-label={`${t("inbox.viewAttachment")}${attachment?.filename ? `: ${attachment.filename}` : ""}`}
          className="group/img relative block cursor-zoom-in overflow-hidden rounded-xl outline outline-1 outline-black/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-forest)] dark:outline-white/10"
        >
          <Image
            unoptimized
            width={640}
            height={480}
            alt={attachment?.filename || ""}
            src={url}
            loading="lazy"
            decoding="async"
            onError={() => {
              if (attachment?.url && !useAuthorizedFallback) setUseAuthorizedFallback(true);
              else setFailed(true);
            }}
            className="block h-auto max-h-[min(60vh,24rem)] w-auto max-w-full object-contain transition-transform duration-200 group-hover/img:scale-[1.01]"
          />
          <span
            aria-hidden
            className="pointer-events-none absolute bottom-2 end-2 inline-flex size-8 items-center justify-center rounded-full bg-black/55 text-white opacity-0 shadow-sm backdrop-blur-sm transition-opacity duration-150 group-hover/img:opacity-100 group-focus-visible/img:opacity-100"
          >
            <Maximize2 className="size-3.5" />
          </span>
        </button>
      ) : isAudio ? (
        <audio
          controls
          src={url}
          preload="metadata"
          onError={() => setFailed(true)}
          className="max-w-full rounded-xl"
        />
      ) : type === "video" ? (
        <video
          controls
          src={url}
          preload="metadata"
          onError={() => setFailed(true)}
          className="block max-h-[min(60vh,24rem)] max-w-full rounded-xl outline outline-1 outline-black/10 dark:outline-white/10"
        />
      ) : null}
      {failed && (
        <div className="flex min-h-10 items-center gap-2 text-xs text-muted-foreground">
          {t("inbox.unavailable")}{" "}
          <button
            type="button"
            className="min-h-10 rounded-md px-2 font-medium text-foreground underline underline-offset-2 transition-colors hover:bg-muted active:scale-[0.96]"
            onClick={async () => {
              try {
                await api(`media/${id}/retry`, {});
                setFailed(false);
                setVersion((v) => v + 1);
              } catch {
                toast.error(t("inbox.error"));
              }
            }}
          >
            {t("inbox.retry")}
          </button>
        </div>
      )}
      {isAudio || (type === "image" && failed) ? (
        <a
          href={downloadUrl}
          target="_blank"
          rel="noreferrer"
          onClick={(event) => {
            if (isPreviewStub) event.preventDefault();
          }}
          aria-label={label}
          className="group/download flex min-h-11 w-full items-center justify-between gap-3 rounded-xl border border-[var(--color-border-subtle)] bg-card/70 px-3 text-xs font-medium text-foreground transition-colors hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-forest)] active:scale-[0.96]"
        >
          <span className="flex min-w-0 items-center gap-2">
            <FileText className="size-4 shrink-0 text-muted-foreground" />
            <span className="truncate">{label}</span>
          </span>
          <Download className="size-4 shrink-0 text-muted-foreground transition-transform group-hover/download:translate-y-0.5" />
        </a>
      ) : type !== "image" ? (
        <div className="group/att flex min-h-12 w-full min-w-[min(15.5rem,72vw)] max-w-full items-stretch overflow-hidden rounded-xl border border-[var(--color-border-subtle)] bg-card/85 shadow-[0_1px_2px_rgba(18,31,27,0.04)] transition-colors hover:border-border hover:bg-card">
          <button
            type="button"
            onClick={() => onPreview(id)}
            onMouseEnter={() => {
              if (!isPreviewStub && descriptor.previewKind === "pdf" && attachment?.state === "ready") {
                prefetchInboxPdfBlob(`/api/whatsapp/inbox/media/${id}`);
              }
            }}
            onPointerDown={() => {
              if (!isPreviewStub && descriptor.previewKind === "pdf" && attachment?.state === "ready") {
                prefetchInboxPdfBlob(`/api/whatsapp/inbox/media/${id}`);
              }
            }}
            aria-label={`${t("inbox.viewAttachment")}: ${displayName}`}
            className="flex min-w-0 flex-1 items-center gap-2.5 px-2.5 py-2 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--color-forest)] active:scale-[0.99]"
          >
            {descriptor.visualKind === "pdf" ? (
              <AttachmentFileIcon kind="pdf" pdfClassName="h-9 w-auto shrink-0 object-contain" />
            ) : (
              <span
                className={cn(
                  "flex size-9 shrink-0 items-center justify-center rounded-lg",
                  descriptor.tileClassName,
                )}
              >
                <AttachmentFileIcon kind={descriptor.visualKind} className="size-4" />
              </span>
            )}
            <span className="min-w-0 flex-1">
              <span className="block truncate text-xs font-semibold leading-snug text-foreground">
                {displayName}
              </span>
              <span className="mt-0.5 flex items-center gap-1 text-[11px] leading-none text-muted-foreground">
                <span>{descriptor.badgeLabel}</span>
                <span aria-hidden>·</span>
                <span className="inline-flex items-center gap-1 font-medium text-[var(--color-forest)] dark:text-emerald-400">
                  <Eye className="size-3 shrink-0" aria-hidden />
                  {t("inbox.preview")}
                </span>
              </span>
            </span>
          </button>
          <a
            href={downloadUrl}
            target="_blank"
            rel="noreferrer"
            download={attachment?.filename || undefined}
            onClick={(event) => {
              event.stopPropagation();
              if (isPreviewStub) event.preventDefault();
            }}
            aria-label={label}
            title={label}
            className="group/download flex min-w-11 shrink-0 items-center justify-center border-s border-[var(--color-border-subtle)] px-2.5 text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--color-forest)] active:scale-[0.96]"
          >
            <Download className="size-4 transition-transform group-hover/download:translate-y-0.5" aria-hidden />
          </a>
        </div>
      ) : null}
    </div>
  );
});
