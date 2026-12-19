"use client";

import { createContext, Suspense, useCallback, useContext, useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import { usePathname, useSearchParams, useRouter as useNativeRouter } from "next/navigation";
import { loadingStore, withLoadingFeedback, type LoadingFeedback } from "@/lib/loading/loading-store";
import { navigationFeedbackForTarget } from "@/lib/loading/navigation-feedback";

type RunNavigation = (callback: () => void, feedback?: LoadingFeedback, href?: string) => void;
const NavigationContext = createContext<RunNavigation>((callback) => callback());

export function LoadingProvider({ children }: { children: ReactNode }) {
  const [pending, startTransition] = useTransition();
  const [revision, setRevision] = useState(0);
  const generations = useRef(new Set<number>());
  const run = useCallback<RunNavigation>((callback, feedback = "global", href) => {
    const resolvedFeedback = navigationFeedbackForTarget(feedback, href, window.location.href, Boolean(document.querySelector(".erp-app-shell")));
    if (resolvedFeedback !== feedback) loadingStore.clearNavigation();
    const id = resolvedFeedback === "global" ? loadingStore.startNavigation(href, true) : undefined;
    if (id !== undefined) generations.current.add(id);
    try {
      startTransition(() => {
        withLoadingFeedback(resolvedFeedback, callback);
        setRevision((value) => value + 1);
      });
    } catch (error) {
      if (id !== undefined) { loadingStore.finishNavigation(id); generations.current.delete(id); }
      throw error;
    }
  }, []);
  useEffect(() => {
    if (pending) return;
    generations.current.forEach((id) => loadingStore.finishNavigation(id));
    generations.current.clear();
  }, [pending, revision]);
  // Next calls instrumentation inside its navigation Transition. Joining that
  // Transition gives native traversal a completion signal even for same-URL redirects.
  useEffect(() => loadingStore.subscribeNavigations((href) => run(() => {}, "global", href)), [run]);
  useEffect(() => {
    const restore = (event: PageTransitionEvent) => { if (event.persisted) loadingStore.clearNavigation(); };
    window.addEventListener("pageshow", restore);
    return () => { window.removeEventListener("pageshow", restore); loadingStore.clearNavigation(); };
  }, []);
  return <NavigationContext.Provider value={run}>{children}<Suspense fallback={null}><RouteCommitObserver /></Suspense></NavigationContext.Provider>;
}

function RouteCommitObserver() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const href = search ? `${pathname}?${search}` : pathname;
  useEffect(() => { if (href) loadingStore.commitRoute(href); }, [href]);
  return null;
}

export function useLoadingNavigation() { return useContext(NavigationContext); }

/** Register pending work from forms/server actions without replacing their existing transitions. */
export function useGlobalLoading(active: boolean, messageKey?: import("@/lib/i18n/message-keys").MessageKey) {
  const handle = useRef<ReturnType<typeof loadingStore.begin> | null>(null);
  useEffect(() => {
    if (active) handle.current = loadingStore.begin({ kind: "action", messageKey });
    return () => { handle.current?.end(); handle.current = null; };
  }, [active, messageKey]);
}

export function useLoadingRouter() {
  const router = useNativeRouter();
  const run = useLoadingNavigation();
  return useMemo(() => ({
    ...router,
    push: (href: string, options?: Parameters<typeof router.push>[1] & { feedback?: LoadingFeedback }) => {
      const { feedback = "global", ...nativeOptions } = options ?? {};
      if (isHashJump(href)) router.push(href, nativeOptions);
      else run(() => router.push(href, nativeOptions), feedback, href);
    },
    replace: (href: string, options?: Parameters<typeof router.replace>[1] & { feedback?: LoadingFeedback }) => {
      const { feedback = "global", ...nativeOptions } = options ?? {};
      if (isHashJump(href)) router.replace(href, nativeOptions);
      else run(() => router.replace(href, nativeOptions), feedback, href);
    },
    refresh: (options?: { feedback?: LoadingFeedback }) => run(() => router.refresh(), options?.feedback ?? "global"),
    back: () => router.back(),
    forward: () => router.forward(),
  }), [router, run]);
}

function isHashJump(href: string) {
  const url = new URL(href, window.location.href);
  return Boolean(url.hash && url.pathname === window.location.pathname && url.search === window.location.search);
}
