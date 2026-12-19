"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, ChevronDown, Inbox, MailOpen, Paperclip, Search, X } from "lucide-react";
import { useI18n } from "@/components/language-provider";
import { AppHeaderSlot, AppHeaderTitleSlot } from "@/components/app-header-slot";
import { useSetMobileHeaderActions } from "@/components/mobile-header-actions";
import { InboxRefreshButton } from "@/components/inbox/refresh-button";
import { WhatsAppContactAvatar } from "@/components/whatsapp/inbox/contact-avatar";
import { cn } from "@/lib/utils";
import { mailboxContact, matchesMailboxSearch } from "@/lib/mailbox/types";
import type { MailboxMessage, MailboxSnapshot } from "@/lib/mailbox/types";
import type { MessageKey } from "@/lib/i18n/message-keys";
import {
  loadMorePlatformSent,
  loadPlatformSentConversationAction,
  loadPlatformSentThread,
  refreshPlatformSent,
} from "@/actions/mailbox/platform-sent";
import "./workspace.css";

/**
 * Read-only Email Inbox for a company that sends through JadeedX-managed email and has no mailbox of its
 * own: what it sent to customers, newest first. The email counterpart of the WhatsApp send-only inbox.
 * It reuses the mailbox workspace styles; there is no compose, reply, sync or message management.
 */

const STATUS_KEYS: Record<string, MessageKey> = {
  queued: "mailbox.status.queued",
  sent: "mailbox.status.sent",
  delivered: "mailbox.status.delivered",
  opened: "mailbox.status.opened",
  bounced: "mailbox.status.bounced",
  complained: "mailbox.status.complained",
  failed: "mailbox.status.failed",
  blocked: "mailbox.status.blocked",
};
const BAD_STATUS = new Set(["bounced", "complained", "failed", "blocked"]);

function StatusChip({ status }: { status: string }) {
  const { t } = useI18n();
  const key = STATUS_KEYS[status];
  if (!key) return null;
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-medium",
        BAD_STATUS.has(status)
          ? "bg-red-500/10 text-red-700 dark:text-red-300"
          : status === "delivered" || status === "opened"
            ? "bg-emerald-500/10 text-emerald-800 dark:text-emerald-300"
            : "bg-muted text-muted-foreground",
      )}
    >
      {t(key)}
    </span>
  );
}

function mergeMessages(current: MailboxMessage[], incoming: MailboxMessage[]) {
  const byId = new Map(current.map((m) => [m.id, m]));
  for (const m of incoming) {
    const previous = byId.get(m.id);
    // Keep a body that is already loaded when the list returns the row without one.
    byId.set(m.id, previous?.html && !m.html ? { ...m, html: previous.html } : m);
  }
  return [...byId.values()].sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));
}

function SentMessage({
  message: m,
  expanded,
  onNeedBody,
}: {
  message: MailboxMessage;
  expanded: boolean;
  onNeedBody: (id: string) => void;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(expanded);
  const [plain, setPlain] = useState(false);
  const needsBody = open && !m.html && m.contentStored !== false;
  useEffect(() => {
    if (needsBody) onNeedBody(m.id);
  }, [needsBody, m.id, onNeedBody]);
  const [images, setImages] = useState(false);
  const doc = `<!doctype html><html><head><meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: ${images ? "https: http:" : ""}; style-src 'unsafe-inline';"><style>body{font:14px/1.7 system-ui;color:#252525;background:white;padding:12px;overflow-wrap:anywhere}img{max-width:100%;height:auto}table{max-width:100%;display:block;overflow:auto}a{color:#265944}</style></head><body dir="auto">${m.html}</body></html>`;
  return (
    <article className="mail-message">
      <button type="button" className="mail-message-trigger" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="min-w-0 flex-1 text-start">
          <strong className="block truncate text-sm leading-5" dir="auto">
            {m.subject || t("mailbox.noSubject")}
          </strong>
          <span className="mail-recipients">
            <span className="mail-recipients-label">{t("mailbox.to")}:</span>{" "}
            <span dir="ltr">{m.toEmails.join(", ")}</span>
            {m.ccEmails.length > 0 && (
              <span className="mail-recipients-cc" dir="ltr">
                {`${t("mailbox.cc")}: ${m.ccEmails.join(", ")}`}
              </span>
            )}
          </span>
        </span>
        <span className="mail-message-meta">
          {m.delivery && <StatusChip status={m.delivery.status} />}
          <time>
            {new Date(m.receivedAt).toLocaleString("en-GB", {
              day: "numeric",
              month: "short",
              hour: "2-digit",
              minute: "2-digit",
            })}
          </time>
          <ChevronDown size={16} aria-hidden className={cn("mail-message-chevron", open && "rotate-180")} />
        </span>
      </button>
      {open && m.delivery?.error && (
        <p className="px-4 pb-2 text-xs text-red-700 dark:text-red-300" role="status">
          {m.delivery.error}
        </p>
      )}
      {!open ? null : m.contentStored === false ? (
        <p className="mail-plain text-muted-foreground">{t("mailbox.contentNotStored")}</p>
      ) : m.html || m.text ? (
        <>
          <div className="mail-body-tools" role="toolbar" aria-label={m.subject || t("mailbox.noSubject")}>
            {m.html && (
              <button type="button" className="mail-tool" aria-pressed={plain} onClick={() => setPlain(!plain)}>
                {t("mailbox.plain")}
              </button>
            )}
            {m.html && !images && (
              <button type="button" className="mail-tool" onClick={() => setImages(true)}>
                {t("mailbox.images")}
              </button>
            )}
          </div>
          {m.html && !plain ? (
            <iframe
              title={m.subject || t("mailbox.noSubject")}
              srcDoc={doc}
              sandbox="allow-popups allow-popups-to-escape-sandbox"
              referrerPolicy="no-referrer"
              className="mail-html"
            />
          ) : (
            <div className="mail-plain" dir="auto">
              {m.text}
            </div>
          )}
        </>
      ) : (
        // Body still loading for the selected row.
        <div className="mail-plain" aria-busy />
      )}
      {open && m.attachments.length > 0 && (
        <div className="mail-attachments">
          {m.attachments.map((a) => (
            <span key={a.id} className="inline-flex items-center gap-2">
              <Paperclip size={16} />
              <span className="min-w-0">
                <strong className="block truncate">{a.filename}</strong>
                <small>{Math.max(1, Math.ceil(a.size / 1024))} KB</small>
              </span>
            </span>
          ))}
        </div>
      )}
    </article>
  );
}

export function PlatformSentInbox({ initial }: { initial: MailboxSnapshot }) {
  const { t, dir, locale } = useI18n();
  const setMobileActions = useSetMobileHeaderActions();
  const [messages, setMessages] = useState(initial.messages);
  const [nextCursor, setNextCursor] = useState(initial.nextCursor ?? null);
  const [query, setQuery] = useState("");
  const [thread, setThread] = useState("");
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [offline, setOffline] = useState(false);
  const refreshingRef = useRef(false);
  const queryRef = useRef("");
  const refreshHandler = useRef<() => Promise<void>>(async () => {});

  // Thread keys are `mailboxId:id`, as in the full workspace, so the ?thread= URL stays compatible.
  const threadId = thread.includes(":") ? thread.slice(thread.indexOf(":") + 1) : thread;
  // One conversation per customer, like a WhatsApp chat: the list shows the latest mail, the thread all of it.
  const visible = messages.filter((m) => matchesMailboxSearch(m, query));
  const counts = new Map<string, number>();
  for (const m of messages) counts.set(m.threadId, (counts.get(m.threadId) ?? 0) + 1);
  const conversations = [...new Map([...visible].reverse().map((m) => [m.threadId, m] as const)).values()].sort(
    (a, b) => b.receivedAt.localeCompare(a.receivedAt),
  );
  const conversation = messages.filter((m) => m.threadId === threadId);
  const active = conversation[0];
  const contact = active && mailboxContact(active);

  const navigate = (values: { thread?: string; q?: string }) => {
    const params = new URLSearchParams(location.search);
    for (const [key, value] of Object.entries(values)) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    if (values.q !== undefined) history.replaceState(null, "", `${location.pathname}?${params}`);
    else history.pushState(null, "", `${location.pathname}?${params}`);
    if (values.thread !== undefined) setThread(values.thread);
    if (values.q !== undefined) {
      setQuery(values.q);
      queryRef.current = values.q;
    }
  };

  useEffect(() => {
    const restore = () => {
      const p = new URLSearchParams(location.search);
      setThread(p.get("thread") || "");
      const q = p.get("q") || "";
      setQuery(q);
      queryRef.current = q;
    };
    restore();
    window.addEventListener("popstate", restore);
    const online = () => setOffline(!navigator.onLine);
    online();
    window.addEventListener("online", online);
    window.addEventListener("offline", online);
    return () => {
      window.removeEventListener("popstate", restore);
      window.removeEventListener("online", online);
      window.removeEventListener("offline", online);
    };
  }, []);

  // Tell the shell a thread is open so the mobile header can adapt, as the full mailbox does.
  useEffect(() => {
    window.dispatchEvent(new CustomEvent("email-inbox:thread", { detail: { open: !!thread } }));
    return () => {
      window.dispatchEvent(new CustomEvent("email-inbox:thread", { detail: { open: false } }));
    };
  }, [thread]);

  // Opening a conversation pulls every mail sent to that customer, not only what the list page loaded.
  useEffect(() => {
    if (!threadId) return;
    let cancelled = false;
    loadPlatformSentConversationAction(threadId)
      .then((all) => {
        if (!cancelled && all.length) setMessages((prev) => mergeMessages(prev, all));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [threadId]);

  // A mail's body loads when it is expanded (list rows carry no HTML).
  const loadBody = useCallback((id: string) => {
    loadPlatformSentThread(id)
      .then((full) => {
        if (full) setMessages((prev) => mergeMessages(prev, [full]));
      })
      .catch(() => {});
  }, []);

  // Server search for mail beyond what is loaded, debounced; the loaded rows filter instantly.
  useEffect(() => {
    if (!query.trim()) return;
    const timer = setTimeout(() => {
      refreshPlatformSent(query)
        .then((next) => {
          if (queryRef.current !== query) return;
          setMessages((prev) => mergeMessages(prev, next.messages));
        })
        .catch(() => {});
    }, 350);
    return () => clearTimeout(timer);
  }, [query]);

  const refresh = async () => {
    if (refreshingRef.current) return;
    refreshingRef.current = true;
    setRefreshing(true);
    setError("");
    try {
      const next = await refreshPlatformSent(undefined, threadId || undefined);
      setMessages((prev) => mergeMessages(prev.filter((m) => !next.messages.some((n) => n.id === m.id)), next.messages));
      setNextCursor(next.nextCursor ?? null);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("mailbox.error"));
    } finally {
      refreshingRef.current = false;
      setRefreshing(false);
    }
  };
  useEffect(() => {
    refreshHandler.current = refresh;
  });

  const loadOlder = async () => {
    if (!nextCursor || busy) return;
    setBusy(true);
    setError("");
    try {
      const next = await loadMorePlatformSent(nextCursor);
      setMessages((prev) => mergeMessages(prev, next.messages));
      setNextCursor(next.nextCursor ?? null);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("mailbox.error"));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!setMobileActions) return;
    setMobileActions(
      <InboxRefreshButton
        label={t("mailbox.refresh")}
        refreshing={refreshing}
        disabled={offline}
        onRefresh={() => refreshHandler.current()}
      />,
    );
    return () => setMobileActions(null);
  }, [setMobileActions, refreshing, offline, t]);

  return (
    <section className={cn("mailbox", thread && "mailbox--reading")} dir={dir} aria-busy={busy}>
      <AppHeaderTitleSlot>
        <span className="inline-flex items-center rounded-full bg-muted px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
          {t("mailbox.sendOnlyBadge")}
        </span>
      </AppHeaderTitleSlot>
      <AppHeaderSlot>
        <div className="flex items-center gap-2">
          <InboxRefreshButton
            label={t("mailbox.refresh")}
            refreshing={refreshing}
            disabled={offline}
            onRefresh={refresh}
          />
        </div>
      </AppHeaderSlot>
      {(error || offline) && (
        <div role="status" className="mail-alert">
          {offline ? t("mailbox.offline") : error}
        </div>
      )}
      <div className="mail-layout">
        <div className="mail-list-pane">
          <div className="mail-list-title">
            <label className="mail-search">
              <Search size={16} />
              <input
                dir="auto"
                aria-label={t("mailbox.search")}
                placeholder={t("mailbox.search")}
                value={query}
                onChange={(e) => navigate({ q: e.target.value })}
              />
              {query && (
                <button type="button" title={t("mailbox.close")} aria-label={t("mailbox.close")} className="mail-icon" onClick={() => navigate({ q: "" })}>
                  <X size={16} />
                </button>
              )}
            </label>
          </div>
          <div className="mail-message-list scrollbar-hide">
            {conversations.map((m) => {
              const person = mailboxContact(m);
              return (
                <div key={m.threadId} className={cn("mail-row", threadId === m.threadId && "mail-row--selected")}>
                  <button className="mail-open-row" onClick={() => navigate({ thread: `${m.mailboxId}:${m.threadId}` })}>
                    <WhatsAppContactAvatar seed={m.avatarSeed || m.id} label={person.email} size={48} className="size-12" />
                    <span className="mail-row-copy">
                      <span className="mail-row-heading">
                        <strong dir="ltr">{person.email}</strong>
                        {(counts.get(m.threadId) ?? 0) > 1 && (
                          <span className="mail-unread-count" aria-label={`${counts.get(m.threadId)}`}>
                            {counts.get(m.threadId)}
                          </span>
                        )}
                        <time>
                          {new Date(m.receivedAt).toLocaleDateString(locale === "ur-ar" ? "ur-PK-u-nu-latn" : "en-GB", {
                            day: "numeric",
                            month: "short",
                          })}
                        </time>
                      </span>
                      <span className="mail-row-subject">{m.subject || t("mailbox.noSubject")}</span>
                      <span className="mail-row-preview flex items-center gap-1.5">
                        {m.delivery && BAD_STATUS.has(m.delivery.status) && <StatusChip status={m.delivery.status} />}
                        {m.attachments.length > 0 && <Paperclip size={12} />} {m.snippet}
                      </span>
                    </span>
                  </button>
                </div>
              );
            })}
            {conversations.length === 0 && (
              <div className="mail-empty">
                <span className="mail-empty-mark">
                  <Inbox size={27} strokeWidth={1.3} />
                </span>
                <h2>{query ? t("inbox.noSearchResults") : t("mailbox.sendOnlyEmpty")}</h2>
                {!query && <p>{t("mailbox.sendOnlyEmptyHelp")}</p>}
              </div>
            )}
          </div>
          {nextCursor && (
            <button className="mail-load-older" disabled={busy || offline} onClick={() => void loadOlder()}>
              {t("mailbox.older")}
              <ChevronDown size={14} />
            </button>
          )}
        </div>
        <main className="mail-reader">
          {active ? (
            <>
              <div className="mail-reader-toolbar">
                <button type="button" title={t("mailbox.back")} aria-label={t("mailbox.back")} className="mail-icon md:!hidden" onClick={() => navigate({ thread: "" })}>
                  <ArrowLeft size={17} />
                </button>
                <WhatsAppContactAvatar seed={active.avatarSeed || active.id} label={contact?.email ?? ""} size={40} className="size-10" />
                <div className="min-w-0 flex-1">
                  <strong className="block truncate text-sm font-semibold" dir="ltr">
                    {contact?.email}
                  </strong>
                </div>
              </div>
              <div className="mail-reader-scroll scrollbar-hide">
                {conversation.map((m, i) => (
                  <SentMessage key={m.id} message={m} expanded={i === 0} onNeedBody={loadBody} />
                ))}
              </div>
            </>
          ) : (
            <div className="mail-empty mail-reader-empty">
              <span className="mail-empty-mark">
                <MailOpen size={34} strokeWidth={1.1} />
              </span>
              <h2>{t("mailbox.select")}</h2>
              <p>{t("mailbox.selectHelp")}</p>
            </div>
          )}
        </main>
      </div>
    </section>
  );
}
