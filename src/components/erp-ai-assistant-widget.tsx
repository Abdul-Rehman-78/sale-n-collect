"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { Dialog } from "@base-ui/react/dialog";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowDown, ArrowUpRight, BarChart3, ChevronDown, ClipboardList, FileClock, Maximize2, Minimize2, Plus, Undo2, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { getAskAiAllowedForSession } from "@/actions/org-permissions";
import { askInsightsAssistant, type AskInsightsAssistantResult } from "@/actions/insights-assistant";
import { InsightsAssistantMessages, type InsightsAssistantMessage } from "@/components/insights/assistant/insights-assistant-messages";
import { useInsightsAssistantPage } from "@/components/insights/insights-assistant-context";
import { Spinner } from "@/components/ui/spinner";
import { AssistantMark } from "@/components/insights/assistant/assistant-mark";
import { beginAssistantRetry, beginAssistantTurn, emptyAssistantConversation, settleAssistantTurn, type AssistantConversation, type AssistantTurn } from "@/components/insights/assistant/assistant-conversation";
import { PromptInput } from "@/components/ui/ai-chat-input";
import { INSIGHTS_ASSISTANT_MAX_QUESTION_LENGTH } from "@/lib/llm/insights/insights-assistant-input";
import { useDashboardPeriod } from "@/components/dashboard-period";
import { defaultInsightsSuggestions } from "@/lib/analytics/insights-assistant-fallback";
import { resolveErpPageFromPath } from "@/lib/assistant/erp-page-context";
import { setErpAssistantChrome } from "@/components/erp-assistant-chrome";
import { useI18n } from "@/components/language-provider";
import { cn } from "@/lib/utils";
import "@/components/insights/assistant/assistant-studio.css";

type Props = {
  offsetBottom?: boolean;
  allowed?: boolean;
  /** `sidebar` embeds the launcher in the sidebar footer on desktop. Phones keep the floating orb. */
  dock?: "float" | "sidebar";
  /** Hide the floating phone orb while the nav drawer (which has its own footer orb) is open. */
  suppressFloating?: boolean;
};
const mobileQuery = "(max-width: 767px)";
function subscribeMobile(callback: () => void) {
  const query = window.matchMedia(mobileQuery);
  query.addEventListener("change", callback);
  return () => query.removeEventListener("change", callback);
}
const mobileSnapshot = () => window.matchMedia(mobileQuery).matches;
const serverMobileSnapshot = () => false;
const subscribeClient = () => () => {};
const clientSnapshot = () => true;
const serverClientSnapshot = () => false;

export function ErpAiAssistantWidget({ offsetBottom = false, allowed, dock = "float", suppressFloating = false }: Props) {
  const { t } = useI18n();
  const pathKey = usePathname() ?? "/";
  const onInsights = pathKey === "/ai";
  const page = useMemo(() => resolveErpPageFromPath(pathKey), [pathKey]);
  const { period } = useDashboardPeriod();
  const { tab, perms: insightsPerms } = useInsightsAssistantPage();
  const isMobile = useSyncExternalStore(subscribeMobile, mobileSnapshot, serverMobileSnapshot);
  const clientReady = useSyncExternalStore(subscribeClient, clientSnapshot, serverClientSnapshot);
  const reducedMotion = useReducedMotion();
  const [fetchedAllowed, setFetchedAllowed] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [maximized, setMaximized] = useState(false);
  const [recording, setRecording] = useState(false);
  const [conversation, setConversation] = useState(emptyAssistantConversation);
  const conversationRef = useRef(conversation);
  const [undo, setUndo] = useState<AssistantConversation | null>(null);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [newReply, setNewReply] = useState(false);
  const [bottomClearance, setBottomClearance] = useState(80);
  const [viewport, setViewport] = useState<{ height: number; top: number } | null>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const scrollContent = useRef<HTMLDivElement>(null);
  const nearBottom = useRef(true);
  const launcher = useRef<HTMLButtonElement>(null);
  const mobilePanel = useRef<HTMLDivElement>(null);
  const mounted = useRef(true);
  const titleId = "jadeedx-assistant-title";
  const pending = conversation.pendingRequestId !== null;
  const visible = allowed === true || (allowed === undefined && fetchedAllowed);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; if (undoTimer.current) clearTimeout(undoTimer.current); };
  }, []);
  useEffect(() => {
    if (allowed !== undefined) return;
    let active = true;
    getAskAiAllowedForSession().then((ok) => { if (active) setFetchedAllowed(ok); }).catch(() => { if (active) setFetchedAllowed(false); });
    return () => { active = false; };
  }, [allowed]);
  useEffect(() => {
    if (!expanded || !isMobile) return;
    const visualViewport = window.visualViewport;
    const update = () => setViewport({ height: visualViewport?.height ?? window.innerHeight, top: visualViewport?.offsetTop ?? 0 });
    update();
    visualViewport?.addEventListener("resize", update);
    visualViewport?.addEventListener("scroll", update);
    window.addEventListener("resize", update);
    return () => {
      visualViewport?.removeEventListener("resize", update);
      visualViewport?.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [expanded, isMobile]);
  useLayoutEffect(() => {
    if (!offsetBottom) return;
    const bottomBar = document.querySelector<HTMLElement>('[aria-label="Superadmin company session"]');
    if (!bottomBar) return;
    const update = () => setBottomClearance(Math.ceil(window.innerHeight - bottomBar.getBoundingClientRect().top) + 16);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(bottomBar);
    window.addEventListener("resize", update);
    return () => { observer.disconnect(); window.removeEventListener("resize", update); };
  }, [offsetBottom]);

  const updateConversation = useCallback((update: (previous: AssistantConversation) => AssistantConversation) => {
    const previous = conversationRef.current;
    const next = update(previous);
    conversationRef.current = next; // Synchronous guard also catches two clicks before React renders.
    setConversation(next);
    return { previous, next };
  }, []);
  const changeDraft = useCallback((draft: string) => { updateConversation((state) => ({ ...state, draft })); }, [updateConversation]);

  const defaultSuggestions = useMemo(() => defaultInsightsSuggestions(insightsPerms ?? {
    canViewInsights: false, canViewSales: true, canViewPurchases: true, canViewDashboard: true,
    canAskAi: true, canGenerateReport: false, canViewCustomers: true,
  }, insightsPerms ? tab : null, page), [insightsPerms, tab, page]);
  const suggestions = useMemo(() => {
    const latest = [...conversation.turns].reverse().find((turn) => turn.status === "complete" &&
      turn.context.pagePath === pathKey && turn.context.period === period && turn.context.tab === (onInsights ? tab : null));
    return (latest?.response?.suggestions?.length ? latest.response.suggestions : defaultSuggestions).slice(0, 3);
  }, [conversation.turns, pathKey, period, tab, onInsights, defaultSuggestions]);
  const messages = useMemo<InsightsAssistantMessage[]>(() => conversation.turns.flatMap((turn): InsightsAssistantMessage[] => [
    { role: "user", id: `${turn.id}-user`, text: turn.question },
    turn.status === "complete" && turn.response
      ? { role: "assistant", id: `${turn.id}-answer`, response: turn.response }
      : turn.status === "error"
        ? { role: "error", id: turn.id, text: turn.error ?? t("assistant.tryAgain") }
        : { role: "pending", id: `${turn.id}-pending` },
  ]), [conversation.turns]);

  useLayoutEffect(() => {
    const element = scroll.current;
    if (!element || !expanded) return;
    if (!conversation.turns.length) { element.scrollTop = 0; setNewReply(false); return; }
    if (nearBottom.current) { element.scrollTop = element.scrollHeight; setNewReply(false); }
    else setNewReply(true);
  }, [conversation.turns, expanded, maximized, isMobile]);
  useEffect(() => {
    if (!expanded || !scroll.current || !scrollContent.current) return;
    const observer = new ResizeObserver(() => {
      if (nearBottom.current && scroll.current && conversationRef.current.turns.length) scroll.current.scrollTop = scroll.current.scrollHeight;
    });
    observer.observe(scroll.current);
    observer.observe(scrollContent.current);
    return () => observer.disconnect();
  }, [expanded, isMobile]);

  function clearUndo() {
    if (undoTimer.current) clearTimeout(undoTimer.current);
    undoTimer.current = null;
    setUndo(null);
  }
  async function runRequest(turn: AssistantTurn) {
    let result: AskInsightsAssistantResult;
    try { result = await askInsightsAssistant({ question: turn.question, ...turn.context }); }
    catch { result = { ok: false, error: "Your request couldn’t be completed. Check your connection and try again." }; }
    if (mounted.current) updateConversation((state) => settleAssistantTurn(state, turn.requestId, result));
  }
  function submit(question: string) {
    if (recording) return;
    const { previous, next } = updateConversation((state) => beginAssistantTurn(state, {
      id: crypto.randomUUID(), requestId: crypto.randomUUID(), question,
      context: { period, tab: onInsights ? tab : null, pagePath: pathKey },
    }));
    if (previous === next) return;
    clearUndo();
    nearBottom.current = true;
    setExpanded(true);
    void runRequest(next.turns[next.turns.length - 1]);
  }
  function retry(turnId: string) {
    if (recording) return;
    const { previous, next } = updateConversation((state) => beginAssistantRetry(state, turnId, crypto.randomUUID()));
    if (previous === next) return;
    clearUndo();
    nearBottom.current = true;
    const turn = next.turns.find((item) => item.id === turnId);
    if (turn) void runRequest(turn);
  }
  function resetConversation() {
    if (conversationRef.current.pendingRequestId || recording) return;
    clearUndo();
    setUndo(conversationRef.current);
    updateConversation((state) => ({ ...emptyAssistantConversation(), remainingQuestions: state.remainingQuestions }));
    nearBottom.current = true;
    undoTimer.current = setTimeout(() => { setUndo(null); undoTimer.current = null; }, 5000);
  }
  function restoreConversation() {
    if (!undo || pending) return;
    updateConversation(() => undo);
    clearUndo();
    nearBottom.current = true;
  }
  function closePanel() {
    setExpanded(false);
    requestAnimationFrame(() => {
      if (isMobile) {
        launcher.current?.focus();
        return;
      }
      const launchers = document.querySelectorAll<HTMLButtonElement>(".erp-sidebar-aside [data-assistant-launcher]");
      [...launchers].find((el) => !el.closest("[inert]"))?.focus();
    });
  }
  const submitRef = useRef(submit);
  const changeDraftRef = useRef(changeDraft);
  useLayoutEffect(() => {
    submitRef.current = submit;
    changeDraftRef.current = changeDraft;
  });
  const askQuestion = useCallback((question: string) => {
    const trimmed = question.trim();
    setExpanded(true);
    if (!trimmed) return;
    if (conversationRef.current.pendingRequestId) {
      changeDraftRef.current(trimmed);
      return;
    }
    submitRef.current(trimmed);
  }, []);
  const togglePanel = useCallback(() => setExpanded((open) => !open), []);
  const dockedDesktop = dock === "sidebar" && !isMobile;
  useLayoutEffect(() => {
    if (!visible) {
      setErpAssistantChrome(null);
      return;
    }
    setErpAssistantChrome({ allowed: true, expanded, toggle: togglePanel, askQuestion });
  }, [visible, expanded, togglePanel, askQuestion]);
  useEffect(() => () => setErpAssistantChrome(null), []);
  useLayoutEffect(() => {
    if (!dockedDesktop) {
      document.documentElement.style.removeProperty("--erp-sidebar-offset");
      document.documentElement.removeAttribute("data-assistant-sidebar-end");
      return;
    }
    const aside = document.querySelector<HTMLElement>(".erp-sidebar-aside");
    if (!aside) return;
    const update = () => {
      const rect = aside.getBoundingClientRect();
      const sidebarEnd = Boolean(aside.closest(".erp-app-shell--sidebar-end"));
      const offset = Math.ceil(sidebarEnd ? window.innerWidth - rect.left : rect.right);
      document.documentElement.style.setProperty("--erp-sidebar-offset", `${offset}px`);
      document.documentElement.toggleAttribute("data-assistant-sidebar-end", sidebarEnd);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(aside);
    window.addEventListener("resize", update);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", update);
      document.documentElement.style.removeProperty("--erp-sidebar-offset");
      document.documentElement.removeAttribute("data-assistant-sidebar-end");
    };
  }, [dockedDesktop]);
  function jumpToReply() {
    nearBottom.current = true;
    setNewReply(false);
    scroll.current?.scrollTo({ top: scroll.current.scrollHeight, behavior: reducedMotion ? "auto" : "smooth" });
  }

  const panelContent = (
    <>
      <header className="jadeedx-assistant-header">
        {pending ? <Spinner className="size-6" /> : <AssistantMark state={recording ? "listening" : "ready"} />}
        <div className="jadeedx-assistant-heading">
          <h2 id={titleId}>{t("assistant.title")}</h2>
        </div>
        <div className="jadeedx-header-actions">
          <button type="button" className="jadeedx-icon-button" aria-label={t("assistant.newConversation")} title={t("assistant.newConversation")} onClick={resetConversation}
            disabled={pending || recording || (!conversation.turns.length && !conversation.draft)}><Plus size={18} aria-hidden /></button>
          {!isMobile && <button type="button" className="jadeedx-icon-button" aria-label={maximized ? t("assistant.restoreSize") : t("assistant.expand")}
            title={maximized ? t("assistant.restoreReading") : t("assistant.expandReading")} aria-expanded={maximized} onClick={() => setMaximized((current) => !current)}>
            {maximized ? <Minimize2 size={16} aria-hidden /> : <Maximize2 size={16} aria-hidden />}
          </button>}
          <button type="button" className="jadeedx-icon-button" aria-label={t("assistant.close")} title={t("assistant.close")} onClick={closePanel}>
            {isMobile ? <X size={19} aria-hidden /> : <ChevronDown size={19} aria-hidden />}
          </button>
        </div>
      </header>
      <div className="jadeedx-assistant-body" ref={scroll} onScroll={() => {
        const element = scroll.current;
        if (!element) return;
        nearBottom.current = element.scrollHeight - element.scrollTop - element.clientHeight < 80;
        if (nearBottom.current) setNewReply(false);
      }}>
        <div ref={scrollContent}>
          {messages.length ? <InsightsAssistantMessages messages={messages} pending={pending || recording} onRetry={retry} /> : (
            <div className="jadeedx-assistant-welcome">
              <span className="jadeedx-eyebrow">{t("assistant.workspace")}</span>
              <h3>{t("assistant.promptTitle")}</h3>
              <p className="jadeedx-welcome-description">{t("assistant.promptSubtitle")}</p>
              <div className="jadeedx-welcome-questions">
                {suggestions.map((question, index) => (
                  <motion.button type="button" key={question} disabled={pending || recording} onClick={() => submit(question)}
                    initial={reducedMotion ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, delay: index * 0.06 }}>
                    <span className="jadeedx-question-icon">{index === 1 ? <BarChart3 size={17} aria-hidden /> : index === 2 ? <ClipboardList size={17} aria-hidden /> : <FileClock size={17} aria-hidden />}</span>
                    <span>{question}</span><ArrowUpRight size={17} className="jadeedx-question-arrow" aria-hidden />
                  </motion.button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
      <footer className="jadeedx-assistant-footer">
        <AnimatePresence initial={false}>
          {newReply && <motion.button type="button" className="jadeedx-new-reply" onClick={jumpToReply}
            initial={{ opacity: 0, y: reducedMotion ? 0 : 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            <ArrowDown size={14} aria-hidden className="icon-directional" /> {t("assistant.newReply")}
          </motion.button>}
        </AnimatePresence>
        {undo && <div className="jadeedx-conversation-undo" role="status"><span>{t("assistant.cleared")}</span><button type="button" onClick={restoreConversation}><Undo2 size={13} aria-hidden />{t("assistant.undo")}</button></div>}
        <PromptInput value={conversation.draft} onChange={changeDraft} onSubmit={submit} pending={pending}
          onRecordingChange={setRecording} active={expanded} autoFocus={!isMobile} faqs={messages.length ? suggestions : []}
          remainingQuestions={conversation.remainingQuestions} maxLength={INSIGHTS_ASSISTANT_MAX_QUESTION_LENGTH} />
      </footer>
    </>
  );

  if (!visible) return null;
  const positionStyle = { "--jadeedx-assistant-bottom": offsetBottom ? `${bottomClearance}px` : "24px" } as CSSProperties;
  const showFloating = !expanded && !dockedDesktop && !suppressFloating;
  return (
    <>
      {showFloating && <motion.button ref={launcher} type="button" data-assistant-launcher="" className={cn("jadeedx-assistant-launcher", offsetBottom && "has-bottom-bar")}
        suppressHydrationWarning
        style={positionStyle} aria-label={t("assistant.openChat")} aria-expanded={false} title={t("assistant.ask")}
        onClick={() => setExpanded(true)} whileTap={reducedMotion ? undefined : { scale: 0.96 }}>
        <AssistantMark className="jadeedx-launcher-orb" />
      </motion.button>}
      {isMobile ? (
        <Dialog.Root open={expanded} onOpenChange={(open) => { if (!open) closePanel(); }}>
          <Dialog.Portal>
            <Dialog.Backdrop className="jadeedx-assistant-backdrop" />
            <Dialog.Popup ref={mobilePanel} className="jadeedx-assistant-panel is-mobile" aria-labelledby={titleId} initialFocus={mobilePanel} finalFocus={launcher}
              style={viewport ? { height: viewport.height, top: viewport.top } : undefined}>
              {panelContent}
            </Dialog.Popup>
          </Dialog.Portal>
        </Dialog.Root>
      ) : clientReady && createPortal(
        <AnimatePresence initial={false}>
          {expanded && <motion.section className={cn("jadeedx-assistant-panel", maximized && "is-maximized", dockedDesktop && "is-sidebar-docked")} style={positionStyle}
            role="dialog" aria-modal="false" aria-labelledby={titleId}
            initial={reducedMotion ? false : { opacity: 0, y: 12, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: reducedMotion ? 0 : 6 }} transition={{ duration: 0.22 }}
            onKeyDown={(event) => { if (event.key === "Escape") { event.stopPropagation(); closePanel(); } }}>
            {panelContent}
          </motion.section>}
        </AnimatePresence>, document.body
      )}
    </>
  );
}
