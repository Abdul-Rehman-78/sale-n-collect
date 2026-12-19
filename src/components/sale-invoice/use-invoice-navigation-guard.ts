"use client";

import { useEffect, useRef } from "react";
import { useLoadingRouter as useRouter } from "@/components/loading/loading-provider";
import { ensureErpHistoryTracking, erpHistoryIndex } from "@/lib/erp-history";

export const INVOICE_NAVIGATION_EVENT = "erp:before-invoice-navigation";

type NavigationConfirmRequest = { message: string; proceed: () => void };
type NavigationConfirmHandler = (request: NavigationConfirmRequest) => void;

let navigationConfirmHandler: NavigationConfirmHandler | null = null;

/** In-app leave confirmation. Returns false when no host is mounted. */
export function subscribeNavigationConfirm(handler: NavigationConfirmHandler) {
  navigationConfirmHandler = handler;
  return () => {
    if (navigationConfirmHandler === handler) navigationConfirmHandler = null;
  };
}

function askNavigationConfirm(message: string, proceed: () => void) {
  if (!navigationConfirmHandler) return false;
  navigationConfirmHandler({ message, proceed });
  return true;
}

export function allowInvoiceNavigation(proceed?: () => void) {
  return window.dispatchEvent(new CustomEvent(INVOICE_NAVIGATION_EVENT, { cancelable: true, detail: { proceed } }));
}

/**
 * `browserUnloadWarning` controls the browser's own "Reload site?" prompt (beforeunload). In-app
 * navigation is always guarded with the ERP dialog. Pass false where the browser prompt should not appear.
 */
export function useInvoiceNavigationGuard(dirty: boolean, message = "You have unsaved invoice changes. Discard them and leave?", onBlockedNavigation?: (proceed: () => void) => void, browserUnloadWarning = true) {
  const router = useRouter();
  const dirtyRef = useRef(dirty);
  const messageRef = useRef(message);
  const promptRef = useRef(onBlockedNavigation);
  useEffect(() => { dirtyRef.current = dirty; }, [dirty]);
  useEffect(() => { messageRef.current = message; }, [message]);
  useEffect(() => { promptRef.current = onBlockedNavigation; }, [onBlockedNavigation]);
  const bypass = () => { dirtyRef.current = false; };
  useEffect(() => {
    ensureErpHistoryTracking();
    const originState = window.history.state;
    const originUrl = window.location.href;
    const originIndex = erpHistoryIndex(originState);
    const confirm = (proceed?: () => void) => {
      if (!dirtyRef.current) return true;
      if (promptRef.current && proceed) {
        promptRef.current(() => { dirtyRef.current = false; proceed(); });
        return false;
      }
      if (proceed && askNavigationConfirm(messageRef.current, () => { dirtyRef.current = false; proceed(); })) return false;
      return window.confirm(messageRef.current);
    };
    const unload = (event: BeforeUnloadEvent) => {
      if (dirtyRef.current) {
        event.preventDefault();
      }
    };
    const beforeNavigate = (event: Event) => {
      const proceed = (event as CustomEvent<{ proceed?: () => void }>).detail?.proceed;
      if (!confirm(proceed)) event.preventDefault(); else dirtyRef.current = false;
    };
    const click = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!link || link.target === "_blank" || link.hasAttribute("download") || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
      const url = new URL(link.href, window.location.href);
      if (url.href === window.location.href || (url.pathname === window.location.pathname && url.search === window.location.search && url.hash)) return;
      const proceed = () => {
        if (url.origin === window.location.origin) router.push(`${url.pathname}${url.search}${url.hash}`);
        else window.location.assign(url.href);
      };
      if (!confirm(proceed)) { event.preventDefault(); event.stopPropagation(); } else dirtyRef.current = false;
    };
    const navigation = (window as unknown as { navigation?: EventTarget & { currentEntry?: { index: number } } }).navigation;
    let traversalDelta: number | null = null;
    let restoring = false;
    const traverse = (event: Event) => {
      if (restoring) return;
      if ((event as Event & { navigationType?: string }).navigationType !== "traverse") return;
      const destination = (event as Event & { destination?: { index: number } }).destination;
      traversalDelta = destination && navigation?.currentEntry ? destination.index - navigation.currentEntry.index : null;
      // Non-cancelable traversals still need the popstate fallback. Do not clear
      // the dirty flag before that event gets a chance to guard the navigation.
      if (event.cancelable) {
        const delta = traversalDelta;
        if (delta == null) return;
        if (!confirm(() => window.history.go(delta))) event.preventDefault();
        else dirtyRef.current = false;
      }
    };
    const pop = (event: PopStateEvent) => {
      if (restoring) { restoring = false; return; }
      if (!dirtyRef.current) return;
      const destinationIndex = erpHistoryIndex(event.state);
      const delta = traversalDelta ?? (destinationIndex != null && originIndex != null ? destinationIndex - originIndex : null);
      traversalDelta = null;
      if (delta != null && delta !== 0) {
        if (!confirm(() => window.history.go(delta))) { event.stopImmediatePropagation(); restoring = true; window.history.go(-delta); }
        else dirtyRef.current = false;
      } else {
        // Older untagged entries have no reliable direction. Restore this review
        // beside the requested entry, which can then be resumed without guessing.
        event.stopImmediatePropagation();
        window.history.pushState(originState, "", originUrl);
        if (confirm(() => window.history.back())) { dirtyRef.current = false; window.history.back(); }
      }
    };
    if (browserUnloadWarning) window.addEventListener("beforeunload", unload);
    window.addEventListener(INVOICE_NAVIGATION_EVENT, beforeNavigate);
    document.addEventListener("click", click, true);
    if (navigation) navigation.addEventListener("navigate", traverse);
    window.addEventListener("popstate", pop, true);
    return () => {
      if (browserUnloadWarning) window.removeEventListener("beforeunload", unload);
      window.removeEventListener(INVOICE_NAVIGATION_EVENT, beforeNavigate);
      document.removeEventListener("click", click, true);
      navigation?.removeEventListener("navigate", traverse);
      window.removeEventListener("popstate", pop, true);
    };
  }, [router]);
  return bypass;
}
