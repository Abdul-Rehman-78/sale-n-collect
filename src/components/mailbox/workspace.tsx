"use client";
import { useState, useEffect, useRef, type ReactNode } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  ChevronDown,
  Clock3,
  Inbox,
  Mail,
  MailOpen,
  Paperclip,
  Reply,
  ReplyAll,
  Search,
  Send,
  Trash2,
  X,
  Maximize2,
  Minus,
  Download,
  Bold,
  Italic,
  List,
  Check,
  Plus,
} from "lucide-react";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { useI18n } from "@/components/language-provider";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { SYNC_LOOKBACK_OPTIONS } from "@/components/email-center/org/view-model";
import { cn } from "@/lib/utils";
import {
  AppHeaderTitleSlot,
  AppHeaderSlot,
} from "@/components/app-header-slot";
import { useSetMobileHeaderActions } from "@/components/mobile-header-actions";
import { Button } from "@/components/ui/button";
import { InboxRefreshButton } from "@/components/inbox/refresh-button";
import { WhatsAppContactAvatar } from "@/components/whatsapp/inbox/contact-avatar";
import type {
  MailboxSnapshot,
  MailboxMessage,
  MailboxDraft,
} from "@/lib/mailbox/types";
import {
  EMAIL_PATTERN,
  isCollectionsBillingMailbox,
  isDemoMailbox,
  mailboxContact,
  matchesMailboxSearch,
  parseRecipients,
} from "@/lib/mailbox/types";
import {
  loadMailbox,
  loadMailboxThreadContent,
  connectExistingMailboxes,
  refreshMailboxes,
  setMailboxSyncLookbackAction,
  markMailboxMessagesRead,
  saveMailboxDraft,
  queueMailboxSend,
  cancelMailboxSend,
  discardMailboxDraft,
  prepareMailboxAttachment,
  confirmMailboxAttachment,
  loadMailboxAllowance,
} from "@/actions/mailbox";
import { EmailAllowanceCounter } from "@/components/collections/email-billing/allowance-counter";
import type { EmailDailyUsage } from "@/lib/collections/email-billing/types";
import "./workspace.css";
function IconButton({
  label,
  children,
  onClick,
  disabled = false,
}: {
  label: string;
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      className="mail-icon"
    >
      {children}
    </button>
  );
}
export function MailboxWorkspace({
  initial,
  allowance: initialAllowance = null,
  backgroundSync = true,
}: {
  initial: MailboxSnapshot;
  allowance?: EmailDailyUsage | null;
  /** False while automatic background mailbox sync is paused (EMAIL_INBOX_BACKGROUND_SYNC not "on"). */
  backgroundSync?: boolean;
}) {
  const { t, dir, locale } = useI18n();
  const setMobileActions = useSetMobileHeaderActions();
  const handlers = useRef({ refresh: () => {}, compose: () => {} });
  const [allowance, setAllowance] = useState<EmailDailyUsage | null>(initialAllowance);
  const [filter, setFilter] = useState("all");
  const [data, setData] = useState(initial);
  const [account, setAccount] = useState("all");
  const [query, setQuery] = useState("");
  const [thread, setThread] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [offline, setOffline] = useState(false);
  /** Set every 30 minutes while the tab is open, so the user can refresh the mailbox themselves. */
  const [refreshDue, setRefreshDue] = useState(false);
  const [draft, setDraft] = useState<MailboxDraft | null>(null);
  const [notice, setNotice] = useState<{
    id: string;
    mailboxId: string;
  } | null>(null);
  const perform = async (work: () => Promise<MailboxSnapshot | void>) => {
    setBusy(true);
    setError("");
    try {
      const next = await work();
      if (next) setData(next);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("mailbox.error"));
    } finally {
      setBusy(false);
      // Sends and refreshes move the allowance, so re-read it after each action.
      loadMailboxAllowance().then(setAllowance).catch(() => {});
    }
  };
  useEffect(() => {
    const restore = () => {
      const p = new URLSearchParams(location.search);
      setAccount(p.get("mailbox") || "all");
      setThread(p.get("thread") || "");
      setQuery(p.get("q") || "");
    };
    restore();
    const params = new URLSearchParams(location.search);
    if (params.has("folder")) {
      params.delete("folder");
      history.replaceState(null, "", `${location.pathname}?${params}`);
    }
    window.addEventListener("popstate", restore);
    const online = () => setOffline(!navigator.onLine);
    online();
    window.addEventListener("online", online);
    window.addEventListener("offline", online);
    // No automatic reload: after 30 minutes the user is asked to refresh, which keeps server work low.
    const timer = setInterval(() => {
      if (!document.hidden) setRefreshDue(true);
    }, 30 * 60 * 1000);
    return () => {
      window.removeEventListener("popstate", restore);
      window.removeEventListener("online", online);
      window.removeEventListener("offline", online);
      clearInterval(timer);
    };
  }, []);
  const navigate = (values: {
    account?: string;
    thread?: string;
    q?: string;
  }) => {
    const params = new URLSearchParams(location.search);
    params.delete("folder");
    for (const [key, value] of Object.entries(values)) {
      const k = key === "account" ? "mailbox" : key;
      if (value) params.set(k, value);
      else params.delete(k);
    }
    if (values.q !== undefined)
      history.replaceState(null, "", `${location.pathname}?${params}`);
    else history.pushState(null, "", `${location.pathname}?${params}`);
    if (values.account !== undefined) setAccount(values.account);
    if (values.thread !== undefined) setThread(values.thread);
    if (values.q !== undefined) setQuery(values.q);
  };
  // Collections billing copies sit in Sent of the billing mailbox; they are listed with its inbox.
  const billingMailboxIds = new Set(
    data.accounts.filter(isCollectionsBillingMailbox).map((a) => a.id),
  );
  const visible = data.messages.filter(
    (m) =>
      (account === "all" || m.mailboxId === account) &&
      (m.folder === "inbox" ||
        (m.folder === "sent" && billingMailboxIds.has(m.mailboxId))) &&
      matchesMailboxSearch(m, query) &&
      (filter === "unread"
        ? !m.read
        : filter === "attachments"
          ? m.attachments.length > 0
          : true),
  );
  const conversations = [
    ...new Map(
      visible
        .map((m) => [`${m.mailboxId}:${m.threadId}`, m] as const)
        .reverse(),
    ).values(),
  ].sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));
  const messages = data.messages
    .filter(
      (m) =>
        `${m.mailboxId}:${m.threadId}` === thread &&
        (account === "all" || m.mailboxId === account),
    )
    .sort((a, b) => a.receivedAt.localeCompare(b.receivedAt));
  const active = messages.at(-1);
  const activeContact = active && mailboxContact(active);
  const compose = (mode?: "reply" | "replyAll" | "forward") => {
    const preferredFromActive = active
      ? data.accounts.find((a) => a.id === active.mailboxId)
      : undefined;
    const selectedAccount = data.accounts.find((a) => a.id === account);
    const firstSendable = data.accounts.find((a) => a.canSend && !isDemoMailbox(a));
    const target =
      (preferredFromActive?.canSend && !isDemoMailbox(preferredFromActive)
        ? preferredFromActive
        : null) ??
      (selectedAccount?.canSend && !isDemoMailbox(selectedAccount)
        ? selectedAccount
        : null) ??
      firstSendable ??
      preferredFromActive ??
      selectedAccount ??
      data.accounts[0];
    if (!target) return;
    const owned = data.accounts.map((a) => a.address.toLowerCase());
    setDraft({
      id: crypto.randomUUID(),
      mailboxId: target.id,
      to:
        mode && mode !== "forward" && active
          ? [
              ...new Set([
                active.fromEmail,
                ...(mode === "replyAll" ? active.toEmails : []),
              ]),
            ].filter((a) => !owned.includes(a.toLowerCase()))
          : [],
      cc:
        mode === "replyAll" && active
          ? active.ccEmails.filter((a) => !owned.includes(a.toLowerCase()))
          : [],
      bcc: [],
      subject:
        mode && active
          ? `${mode === "forward" ? "Fwd:" : "Re:"} ${active.subject.replace(/^(Re:|Fwd:)\s*/i, "")}`
          : "",
      html:
        mode === "forward" && active
          ? `<p></p><blockquote>${active.html || active.text.replaceAll("&", "&amp;").replaceAll("<", "&lt;")}</blockquote>`
          : "",
      version: 0,
      inReplyTo:
        mode && mode !== "forward" && active ? active.rfcMessageId : "",
      references:
        mode && mode !== "forward" && active ? active.rfcMessageId : "",
      updatedAt: new Date().toISOString(),
    });
  };
  const showAutoSyncOff = !backgroundSync && data.accounts.length > 0 && !data.needsMigration;
  const refreshingRef = useRef(false);
  const [refreshing, setRefreshing] = useState(false);
  // One refresh at a time (desktop, mobile and banner buttons all land here). The list updates in place.
  const refresh = async () => {
    if (refreshingRef.current || busy) return;
    refreshingRef.current = true;
    setRefreshing(true);
    try {
      await perform(async () => {
        const targetIds = data.accounts
          .filter((a) => account === "all" || a.id === account)
          .map((a) => a.id);
        const next = await refreshMailboxes(targetIds, false, thread || undefined);
        // Keep bodies that are already loaded for messages the new snapshot returns without them.
        const loaded = new Map(
          data.messages.filter((m) => m.html || m.headers).map((m) => [m.id, m]),
        );
        return {
          ...next,
          messages: next.messages.map((m) => {
            if (m.html || m.headers) return m;
            const previous = loaded.get(m.id);
            return previous ? { ...m, html: previous.html, headers: previous.headers } : m;
          }),
        };
      });
    } finally {
      refreshingRef.current = false;
      setRefreshing(false);
    }
  };
  useEffect(() => {
    handlers.current = { refresh, compose: () => compose() };
  });
  const loadedThreadsRef = useRef(new Set<string>());
  useEffect(() => {
    if (!thread) return;
    const sep = thread.indexOf(":");
    if (sep <= 0) return;
    const mId = thread.slice(0, sep);
    const tId = thread.slice(sep + 1);
    if (!mId || !tId || loadedThreadsRef.current.has(thread)) return;
    const threadMsgs = data.messages.filter(
      (m) => m.mailboxId === mId && m.threadId === tId,
    );
    if (!threadMsgs.length) return;
    if (threadMsgs.some((m) => Boolean(m.html || m.headers))) {
      loadedThreadsRef.current.add(thread);
      return;
    }
    let cancelled = false;
    void loadMailboxThreadContent(mId, tId)
      .then((bodies) => {
        if (cancelled) return;
        loadedThreadsRef.current.add(thread);
        if (!bodies.length) return;
        const byId = new Map(bodies.map((b) => [b.id, b]));
        setData((prev) => ({
          ...prev,
          messages: prev.messages.map((m) => {
            const found = byId.get(m.id);
            return found ? { ...m, html: found.html, headers: found.headers } : m;
          }),
        }));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [thread, data.messages]);
  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent("email-inbox:thread", { detail: { open: !!thread } }),
    );
    return () => {
      window.dispatchEvent(
        new CustomEvent("email-inbox:thread", { detail: { open: false } }),
      );
    };
  }, [thread]);
  // Account and sync-lookback selects: shown in the page header (md+) and inside the list pane on mobile.
  const headerFilters = (
    <div className="flex w-full min-w-0 items-center gap-2 md:w-auto">
      {data.accounts.length > 1 && (
        <ErpDropdown
          aria-label={t("mailbox.allAccounts")}
          value={account}
          onChange={(v) => navigate({ account: v, thread: "" })}
          size="sm"
          options={[
            { value: "all", label: t("mailbox.allAccounts") },
            ...data.accounts.map((a) => ({
              value: a.id,
              label: a.address || a.name,
            })),
          ]}
          className="!h-10 !min-h-10 !bg-white !px-3 min-w-0 flex-1 md:flex-none md:w-56 whitespace-nowrap [&>span]:truncate"
        />
      )}
      <ErpDropdown
        aria-label={t("emailOrg.sync.lookback")}
        value={String(data.syncLookbackMinutes ?? 10080)}
        disabled={busy}
        onChange={(v) =>
          void perform(async () => {
            const result = await setMailboxSyncLookbackAction(Number(v));
            if (!result.ok) {
              setError(result.message ?? t("mailbox.error"));
              return;
            }
            return loadMailbox();
          })
        }
        size="sm"
        className="!h-10 !min-h-10 !bg-white !px-3 w-[128px] shrink-0 md:w-44 whitespace-nowrap [&>span]:truncate"
        options={SYNC_LOOKBACK_OPTIONS.map((option) => ({
          value: String(option.minutes),
          label: t(option.labelKey),
        }))}
      />
    </div>
  );
  useEffect(() => {
    if (!setMobileActions) return;
    setMobileActions(
      <>
        <InboxRefreshButton
          label={t("mailbox.refresh")}
          refreshing={refreshing}
          disabled={offline || !data.accounts.length}
          onRefresh={() => handlers.current.refresh()}
        />
        <Button
          size="icon"
          className="!size-10 !rounded-xl"
          aria-label={t("mailbox.compose")}
          disabled={!data.accounts.length || !!draft}
          onClick={() => handlers.current.compose()}
        >
          <Plus className="size-4" />
        </Button>
      </>,
    );
    return () => setMobileActions(null);
  }, [
    setMobileActions,
    refreshing,
    offline,
    data.accounts.length,
    draft,
    t,
  ]);
  return (
    <section
      className={cn("mailbox", thread && "mailbox--reading")}
      dir={dir}
      aria-busy={busy}
    >
      {(data.accounts.some(isDemoMailbox) || showAutoSyncOff) && (
        <AppHeaderTitleSlot>
          {data.accounts.some(isDemoMailbox) && (
            <span className="inline-flex items-center rounded-full bg-amber-500/10 px-2.5 py-1 text-[11px] font-medium text-amber-800 dark:text-amber-200">
              {t("mailbox.demo")}
            </span>
          )}
          {showAutoSyncOff && (
            <span role="status" className="ms-2 inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-[11px] text-muted-foreground">
              <span className="size-1.5 rounded-full bg-muted-foreground/50" />
              {t("mailbox.autoSyncOff")}
            </span>
          )}
        </AppHeaderTitleSlot>
      )}
      <AppHeaderSlot>
        <div className="flex items-center gap-2">
          <EmailAllowanceCounter usage={allowance} className="h-10" />
          {headerFilters}
          <InboxRefreshButton
            label={t("mailbox.refresh")}
            refreshing={refreshing}
            disabled={offline || !data.accounts.length}
            onRefresh={() => {
              setRefreshDue(false);
              return refresh();
            }}
          />
          <Button
            className="!h-10 !rounded-xl px-3"
            aria-label={t("mailbox.compose")}
            disabled={!data.accounts.length || !!draft}
            onClick={() => compose()}
          >
            <Plus className="size-4" />
            <span className="hidden xl:inline">{t("mailbox.compose")}</span>
          </Button>
        </div>
      </AppHeaderSlot>
      {(error || offline || data.needsMigration) && (
        <div role="status" className="mail-alert">
          {offline
            ? t("mailbox.offline")
            : data.needsMigration
              ? t("mailbox.migration")
              : error}
        </div>
      )}
      {refreshDue && !busy && !offline ? (
        <div role="status" className="mail-alert flex flex-wrap items-center justify-between gap-3">
          <span>New mail may be waiting. Refresh to check.</span>
          <Button
            size="sm"
            className="!rounded-xl"
            onClick={() => {
              setRefreshDue(false);
              refresh();
            }}
          >
            Refresh
          </Button>
        </div>
      ) : null}
      <div className="mail-layout">
        <div className="mail-list-pane">
          <div className="mail-list-title">
            <div className="flex w-full min-w-0 items-center gap-2 md:hidden">
              {headerFilters}
            </div>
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
                <IconButton
                  label={t("mailbox.close")}
                  onClick={() => navigate({ q: "" })}
                >
                  <X size={16} />
                </IconButton>
              )}
            </label>
            <div
              className="mail-filter-pills"
              role="group"
              aria-label={t("mailbox.inbox")}
            >
              {(["all", "unread", "attachments"] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  aria-pressed={filter === tab}
                  onClick={() => setFilter(tab)}
                >
                  {t(
                    tab === "all"
                      ? "inbox.all"
                      : tab === "unread"
                        ? "inbox.unread"
                        : "mailbox.attachment",
                  )}
                  {tab === "unread" &&
                    data.messages.some(
                      (m) => !m.read && m.folder === "inbox",
                    ) && (
                      <span className="mail-unread-count">
                        {
                          data.messages.filter(
                            (m) =>
                              !m.read &&
                              m.folder === "inbox" &&
                              (account === "all" || m.mailboxId === account),
                          ).length
                        }
                      </span>
                    )}
                </button>
              ))}
            </div>
          </div>
          <div className="mail-message-list scrollbar-hide">
            {conversations.map((m) => {
              const contact = mailboxContact(m);
              return (
                <div
                  key={m.id}
                  className={cn(
                    "mail-row",
                    !m.read && "mail-row--unread",
                    thread === `${m.mailboxId}:${m.threadId}` &&
                      "mail-row--selected",
                  )}
                >
                  <button
                    className="mail-open-row"
                    onClick={() => {
                      navigate({ thread: `${m.mailboxId}:${m.threadId}` });
                      if (!m.read) {
                        setData((prev) => ({
                          ...prev,
                          messages: prev.messages.map((item) =>
                            item.id === m.id ? { ...item, read: true } : item,
                          ),
                        }));
                        void markMailboxMessagesRead([m.id]).catch(() => {});
                      }
                    }}
                  >
                    <WhatsAppContactAvatar
                      seed={m.avatarSeed || m.id}
                      label={contact.name || contact.email}
                      size={48}
                      className="size-12"
                    />
                    <span className="mail-row-copy">
                      <span className="mail-row-heading">
                        <strong>{contact.name || contact.email}</strong>
                        <time>
                          {new Date(m.receivedAt).toLocaleDateString(
                            locale === "ur-ar" ? "ur-PK-u-nu-latn" : "en-GB",
                            {
                              day: "numeric",
                              month: "short",
                            },
                          )}
                        </time>
                      </span>
                      <span className="mail-row-subject">
                        {m.subject || t("mailbox.noSubject")}
                      </span>
                      <span className="mail-row-preview">
                        {m.attachments.length > 0 && <Paperclip size={12} />}{" "}
                        {m.snippet}
                      </span>
                    </span>
                    {!m.read && (
                      <span
                        className="mail-unread-dot"
                        aria-label={t("inbox.unread")}
                      />
                    )}
                  </button>
                </div>
              );
            })}
            {conversations.length === 0 && (
              <div className="mail-empty">
                <span className="mail-empty-mark">
                  <Inbox size={27} strokeWidth={1.3} />
                </span>
                <h2>{t("mailbox.empty")}</h2>
                <p>{t("mailbox.emptyHelp")}</p>
                {!data.accounts.length && !data.needsMigration && (
                  <button
                    className="mail-primary mt-4"
                    onClick={() => void perform(connectExistingMailboxes)}
                  >
                    {t("mailbox.connect")}
                  </button>
                )}
              </div>
            )}
          </div>
          <button
            className="mail-load-older"
            disabled={busy || !data.accounts.length}
            onClick={() =>
              void perform(() => {
                const targetIds = data.accounts
                  .filter((a) => account === "all" || a.id === account)
                  .map((a) => a.id);
                return refreshMailboxes(targetIds, true);
              })
            }
          >
            {t("mailbox.older")}
            <ChevronDown size={14} />
          </button>
        </div>
        <main className="mail-reader">
          {active ? (
            <>
              <div className="mail-reader-toolbar">
                <IconButton
                  label={t("mailbox.back")}
                  onClick={() => navigate({ thread: "" })}
                >
                  <ArrowLeft size={17} />
                </IconButton>
                <WhatsAppContactAvatar
                  seed={active.avatarSeed || active.id}
                  label={activeContact?.name || activeContact?.email || ""}
                  size={40}
                  className="size-10"
                />
                <div className="min-w-0 flex-1">
                  <strong className="block truncate text-sm font-semibold">
                    {activeContact?.name || activeContact?.email}
                  </strong>
                  {activeContact?.name && activeContact.email && (
                    <span
                      className="block truncate text-xs text-muted-foreground"
                      dir="ltr"
                    >
                      {activeContact.email}
                    </span>
                  )}
                </div>
                <IconButton
                  label={t("mailbox.reply")}
                  onClick={() => compose("reply")}
                >
                  <Reply size={18} />
                </IconButton>
              </div>
              <div className="mail-reader-scroll scrollbar-hide">
                <h2 className="mail-subject" dir="auto">
                  {active.subject || t("mailbox.noSubject")}
                </h2>
                {messages.map((m, i) => (
                  <MailMessage
                    key={m.id}
                    message={m}
                    expanded={i === messages.length - 1}
                  />
                ))}
              </div>
              <div className="mail-reader-footer">
                <div className="mail-reply-actions">
                  <button onClick={() => compose("reply")}>
                    <Reply size={16} />
                    {t("mailbox.reply")}
                  </button>
                  <button onClick={() => compose("replyAll")}>
                    <ReplyAll size={16} />
                    {t("mailbox.replyAll")}
                  </button>
                  <button onClick={() => compose("forward")}>
                    <ArrowUpRight size={16} />
                    {t("mailbox.forward")}
                  </button>
                </div>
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
      {notice && (
        <div className="mail-toast" role="status">
          <Check size={17} />
          {t("mailbox.queued")}
          <button
            onClick={() =>
              void perform(async () => {
                const value = await cancelMailboxSend(
                  notice.id,
                  notice.mailboxId,
                );
                setDraft({ ...value, id: crypto.randomUUID(), version: 0 });
                setNotice(null);
                return loadMailbox();
              })
            }
          >
            {t("mailbox.undo")}
          </button>
          <IconButton
            label={t("mailbox.close")}
            onClick={() => setNotice(null)}
          >
            <X size={14} />
          </IconButton>
        </div>
      )}
      {draft && (
        <Composer
          key={draft.id}
          initial={draft}
          accounts={data.accounts}
          offline={offline}
          onClose={() => {
            setDraft(null);
            void loadMailbox()
              .then(setData)
              .catch(() => {});
          }}
          onSent={(id) => {
            setNotice({ id, mailboxId: draft.mailboxId });
            setDraft(null);
            void loadMailbox()
              .then(setData)
              .catch(() => {});
          }}
        />
      )}
    </section>
  );
}
function MailMessage({
  message: m,
  expanded,
}: {
  message: MailboxMessage;
  expanded: boolean;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(expanded);
  const [plain, setPlain] = useState(false);
  const [images, setImages] = useState(false);
  const contact = mailboxContact(m);
  const doc = `<!doctype html><html><head><meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${images ? "https: http:" : "'none'"}; style-src 'unsafe-inline';"><style>body{font:14px/1.7 system-ui;color:#252525;background:white;padding:12px;overflow-wrap:anywhere}img{max-width:100%;height:auto}table{max-width:100%;display:block;overflow:auto}a{color:#265944}blockquote{border-inline-start:2px solid #ddd;margin:12px 0;padding-inline-start:12px}</style></head><body dir="auto">${m.html}</body></html>`;
  return (
    <article className="mail-message">
      <button
        type="button"
        className="mail-message-trigger"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
      >
        <WhatsAppContactAvatar
          seed={m.avatarSeed || m.id}
          label={contact.name || contact.email}
          size={32}
          className="size-8"
        />
        <span className="min-w-0 flex-1 text-start">
          <strong className="block truncate text-sm leading-5">
            {contact.name || contact.email}
          </strong>
          <span className="mail-recipients">
            <span className="mail-recipients-label">
              {m.folder === "sent" ? t("mailbox.from") : t("mailbox.to")}:
            </span>{" "}
            <span dir="ltr">
              {m.folder === "sent"
                ? m.fromName
                  ? `${m.fromName} <${m.fromEmail}>`
                  : m.fromEmail
                : m.toEmails.join(", ")}
            </span>
            {open && m.ccEmails.length > 0 && (
              <span className="mail-recipients-cc" dir="ltr">
                {`${t("mailbox.cc")}: ${m.ccEmails.join(", ")}`}
              </span>
            )}
          </span>
        </span>
        <span className="mail-message-meta">
          <time>
            {new Date(m.receivedAt).toLocaleString("en-GB", {
              day: "numeric",
              month: "short",
              hour: "2-digit",
              minute: "2-digit",
            })}
          </time>
          <ChevronDown
            size={16}
            aria-hidden
            className={cn("mail-message-chevron", open && "rotate-180")}
          />
        </span>
      </button>
      {open && (
        <>
          <div
            className="mail-body-tools"
            role="toolbar"
            aria-label={m.subject || t("mailbox.noSubject")}
          >
            <button
              type="button"
              className="mail-tool"
              aria-pressed={plain}
              onClick={() => setPlain(!plain)}
            >
              {t("mailbox.plain")}
            </button>
            {m.html && !images && (
              <button
                type="button"
                className="mail-tool"
                onClick={() => setImages(true)}
              >
                {t("mailbox.images")}
              </button>
            )}
            <a className="mail-tool" href={`/api/mailbox/message/${m.id}`}>
              <Download size={13} aria-hidden />
              {t("mailbox.original")}
            </a>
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
          {m.attachments.length > 0 && (
            <div className="mail-attachments">
              {m.attachments.map((a) => (
                <a
                  key={a.id}
                  href={`/api/mailbox/message/${m.id}?attachment=${a.id}`}
                >
                  <Paperclip size={16} />
                  <span className="min-w-0">
                    <strong className="block truncate">{a.filename}</strong>
                    <small>{Math.ceil(a.size / 1024)} KB</small>
                  </span>
                  <Download size={14} />
                </a>
              ))}
            </div>
          )}
          <details className="mail-headers">
            <summary>{t("mailbox.headers")}</summary>
            <pre>{m.headers}</pre>
          </details>
        </>
      )}
    </article>
  );
}
function Composer({
  initial,
  accounts,
  offline,
  onClose,
  onSent,
}: {
  initial: MailboxDraft;
  accounts: MailboxSnapshot["accounts"];
  offline: boolean;
  onClose: () => void;
  onSent: (id: string) => void;
}) {
  const { t } = useI18n();
  const [value, setValue] = useState(initial);
  const [to, setTo] = useState(initial.to.join(", "));
  const [cc, setCc] = useState(initial.cc.join(", "));
  const [bcc, setBcc] = useState(initial.bcc.join(", "));
  const [extras, setExtras] = useState(!!cc || !!bcc);
  const [min, setMin] = useState(false);
  const [max, setMax] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [files, setFiles] = useState<{ id: string; filename: string }[]>(
    (initial.attachmentIds ?? []).map((id) => ({
      id,
      filename: t("mailbox.attachment"),
    })),
  );
  const [uploading, setUploading] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const [schedule, setSchedule] = useState("");
  const [discardOpen, setDiscardOpen] = useState(false);
  const saving = useRef(false);
  const editor = useEditor({
    extensions: [StarterKit],
    content: initial.html,
    immediatelyRender: false,
    editorProps: {
      attributes: {
        class: "mail-editor",
        dir: "auto",
        "aria-label": t("mailbox.compose"),
      },
    },
  });
  const content = () => ({
    ...value,
    attachmentIds: files.map((f) => f.id),
    to: parseRecipients(to),
    cc: parseRecipients(cc),
    bcc: parseRecipients(bcc),
    html: editor?.getHTML() ?? value.html,
  });
  const save = async () => {
    if (saving.current || offline) return null;
    saving.current = true;
    setStatus(t("mailbox.saving"));
    try {
      const next = await saveMailboxDraft(content());
      setValue(next);
      setStatus(t("mailbox.saved"));
      setError("");
      return next;
    } catch (e) {
      setError(e instanceof Error ? e.message : t("mailbox.error"));
      return null;
    } finally {
      saving.current = false;
    }
  };
  // Autosave runs only when an editable field changed since the last successful save. Server-returned
  // metadata (ids, timestamps) is left out of the fingerprint so a save cannot trigger the next one.
  const draftFingerprint = () =>
    JSON.stringify({
      subject: value.subject,
      to,
      cc,
      bcc,
      html: editor?.getHTML() ?? null,
      attachmentIds: files.map((f) => f.id),
    });
  const fingerprintRef = useRef(draftFingerprint);
  const savedFingerprint = useRef<string | null>(null);
  const saveRef = useRef(save);
  useEffect(() => {
    saveRef.current = save;
    fingerprintRef.current = draftFingerprint;
  });
  useEffect(() => {
    const timer = setInterval(() => {
      const fingerprint = fingerprintRef.current();
      if (fingerprint === savedFingerprint.current) return;
      void saveRef.current().then((next) => {
        if (next) savedFingerprint.current = fingerprint;
      });
    }, 15000);
    const guard = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", guard);
    return () => {
      clearInterval(timer);
      window.removeEventListener("beforeunload", guard);
    };
  }, []);
  const send = async () => {
    setError("");
    const toList = parseRecipients(to);
    if (!toList.length) {
      setError("Add a recipient.");
      return;
    }
    const invalid = [...toList, ...parseRecipients(cc), ...parseRecipients(bcc)].find(
      (addr) => !EMAIL_PATTERN.test(addr),
    );
    if (invalid) {
      setError(`Enter a valid email address (${invalid}).`);
      return;
    }
    if (schedule && !Number.isFinite(Date.parse(schedule))) {
      setError("Choose a valid send time.");
      return;
    }
    setBusy(true);
    try {
      const saved = await save();
      if (!saved) return;
      const result = await queueMailboxSend(
        saved,
        schedule ? new Date(schedule).toISOString() : undefined,
      );
      onSent(result.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("mailbox.error"));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section
      className={cn(
        "mail-composer",
        min && "mail-composer--min",
        max && "mail-composer--max",
      )}
      role="dialog"
      aria-label={t("mailbox.compose")}
    >
      <header>
        <strong>{value.subject || t("mailbox.compose")}</strong>
        <div className="ms-auto flex">
          <IconButton
            label={t("mailbox.minimize")}
            onClick={() => setMin(!min)}
          >
            <Minus size={16} />
          </IconButton>
          <IconButton
            label={t("mailbox.maximize")}
            onClick={() => {
              setMax(!max);
              setMin(false);
            }}
          >
            <Maximize2 size={15} />
          </IconButton>
          <IconButton
            label={t("mailbox.close")}
            onClick={() =>
              void save().then((v) => {
                if (v) onClose();
              })
            }
          >
            <X size={17} />
          </IconButton>
        </div>
      </header>
      <div className="mail-composer-body scrollbar-hide">
        {accounts.some((a) => a.id === value.mailboxId && isDemoMailbox(a)) && (
          <p className="px-5 pt-3 text-xs text-muted-foreground" role="status">
            {t("mailbox.demoHelp")}
          </p>
        )}
        <div className="mail-from">
          <Mail size={15} />
          <span dir="ltr">
            {accounts.find((a) => a.id === value.mailboxId)?.address}
          </span>
        </div>
        {[
          [t("mailbox.to"), to, setTo],
          ...(extras
            ? [
                [t("mailbox.cc"), cc, setCc],
                [t("mailbox.bcc"), bcc, setBcc],
              ]
            : []),
        ].map(([label, entry, setter]) => (
          <label className="mail-compose-field" key={String(label)}>
            <span>{String(label)}</span>
            <input
              dir="auto"
              aria-label={String(label)}
              value={String(entry)}
              onChange={(e) => (setter as (v: string) => void)(e.target.value)}
              inputMode="email"
            />
            {label === t("mailbox.to") && (
              <button type="button" onClick={() => setExtras(!extras)}>
                Cc/Bcc
              </button>
            )}
          </label>
        ))}
        <label className="mail-compose-field">
          <span>{t("mailbox.subject")}</span>
          <input
            dir="auto"
            value={value.subject}
            onChange={(e) => setValue({ ...value, subject: e.target.value })}
          />
        </label>
        <div className="mail-editor-toolbar" aria-label={t("mailbox.format")}>
          <IconButton
            label={t("mailbox.bold")}
            onClick={() => editor?.chain().focus().toggleBold().run()}
          >
            <Bold size={15} />
          </IconButton>
          <IconButton
            label={t("mailbox.italic")}
            onClick={() => editor?.chain().focus().toggleItalic().run()}
          >
            <Italic size={15} />
          </IconButton>
          <IconButton
            label={t("mailbox.list")}
            onClick={() => editor?.chain().focus().toggleBulletList().run()}
          >
            <List size={15} />
          </IconButton>
          <span
            className="ms-auto px-2 text-[11px] text-muted-foreground"
            role="status"
          >
            {status}
          </span>
        </div>
        <EditorContent editor={editor} />
        <div className="mail-attachments px-5">
          {files.map((f) => (
            <span
              key={f.id}
              className="flex items-center gap-2 rounded-xl bg-muted p-2 text-xs"
            >
              <Paperclip size={13} />
              {f.filename}
              <IconButton
                label={t("mailbox.close")}
                onClick={() => setFiles(files.filter((a) => a.id !== f.id))}
              >
                <X size={13} />
              </IconButton>
            </span>
          ))}
        </div>
        {schedule && (
          <label className="mail-compose-field">
            <Clock3 size={15} />
            <input
              aria-label={t("mailbox.schedule")}
              type="datetime-local"
              value={schedule}
              onChange={(e) => setSchedule(e.target.value)}
            />
            <small>{Intl.DateTimeFormat().resolvedOptions().timeZone}</small>
          </label>
        )}
        {error && (
          <p role="alert" className="mail-alert">
            {error}
          </p>
        )}
      </div>
      <footer>
        <input
          ref={fileInput}
          type="file"
          multiple
          className="hidden"
          onChange={async (event) => {
            const chosen = Array.from(event.target.files ?? []);
            setUploading(true);
            setError("");
            try {
              for (const file of chosen) {
                const upload = await prepareMailboxAttachment(
                  value.mailboxId,
                  file.name,
                  file.size,
                  file.type,
                );
                const result = await fetch(upload.url, {
                  method: "PUT",
                  headers: {
                    "Content-Type": file.type || "application/octet-stream",
                  },
                  body: file,
                });
                if (!result.ok) throw new Error(t("mailbox.error"));
                const attached = await confirmMailboxAttachment(
                  value.mailboxId,
                  upload.id,
                );
                setFiles((previous) => [...previous, attached]);
              }
            } catch (e) {
              setError(e instanceof Error ? e.message : t("mailbox.error"));
            } finally {
              setUploading(false);
              event.target.value = "";
            }
          }}
        />
        <button
          className="mail-primary"
          disabled={
            busy ||
            offline ||
            uploading ||
            !accounts.find((a) => a.id === value.mailboxId)?.canSend
          }
          onClick={() => void send()}
        >
          <Send size={15} />
          {busy ? t("mailbox.saving") : t("mailbox.send")}
        </button>
        <IconButton
          label={t("mailbox.attachment")}
          disabled={uploading || offline}
          onClick={() => fileInput.current?.click()}
        >
          <Paperclip size={17} className={uploading ? "animate-pulse" : ""} />
        </IconButton>
        <IconButton
          label={t("mailbox.schedule")}
          onClick={() =>
            setSchedule(
              schedule
                ? ""
                : new Date(
                    Date.now() +
                      3600000 -
                      new Date().getTimezoneOffset() * 60000,
                  )
                    .toISOString()
                    .slice(0, 16),
            )
          }
        >
          <Clock3 size={17} />
        </IconButton>
        <button
          className="text-xs text-muted-foreground"
          onClick={() => void save()}
        >
          {t("mailbox.save")}
        </button>
        <IconButton
          label={t("mailbox.discard")}
          onClick={() => setDiscardOpen(true)}
        >
          <Trash2 size={16} />
        </IconButton>
      </footer>
      <ConfirmDialog
        open={discardOpen}
        onOpenChange={setDiscardOpen}
        title={t("mailbox.discardConfirm")}
        confirmLabel={t("mailbox.discard")}
        cancelLabel={t("mailbox.cancel")}
        confirmVariant="destructive"
        onConfirm={() =>
          discardMailboxDraft(value.id, value.mailboxId)
            .then(onClose)
            .catch(() => setError(t("mailbox.error")))
        }
      />
    </section>
  );
}
