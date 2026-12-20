import type { MessageKey } from "@/lib/i18n/message-keys";

export type LoadingKind = "route" | "language" | "action";
export type LoadingFeedback = "global" | "local" | "silent";
export type LoadingDescription = { kind: LoadingKind; message?: string; messageKey?: MessageKey };
export type LoadingHandle = { update: (description: LoadingDescription) => void; end: () => void };
export type LoadingSnapshot = {
  phase: "idle" | "waiting" | "visible" | "exiting";
  active: number;
  kind?: LoadingKind;
  message?: string;
  messageKey?: MessageKey;
};
export const EMPTY_LOADING: LoadingSnapshot = { phase: "idle", active: 0 };
const PRIORITY: Record<LoadingKind, number> = { route: 0, language: 1, action: 2 };

/** Owns timing and operation identity; DOM/focus ownership belongs to the single host. */
export function createLoadingStore() {
  const operations = new Map<number, LoadingDescription>();
  const listeners = new Set<() => void>();
  const navigationListeners = new Set<(href: string) => void>();
  let snapshot = EMPTY_LOADING;
  let sequence = 0;
  let visibleAt = 0;
  let committedHref: string | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let navigation: { id: number; href: string | undefined; managed: boolean; handle: LoadingHandle } | undefined;

  function publish(next: LoadingSnapshot) {
    snapshot = next;
    listeners.forEach((listener) => listener());
  }
  function clearTimer() { clearTimeout(timer); timer = undefined; }
  function reconcile() {
    clearTimer();
    if (operations.size) {
      let selected: LoadingDescription | undefined;
      for (const operation of operations.values()) {
        if (!selected || PRIORITY[operation.kind] >= PRIORITY[selected.kind]) selected = operation;
      }
      const phase = snapshot.phase === "idle" ? "waiting" : snapshot.phase === "exiting" ? "visible" : snapshot.phase;
      publish({ phase, active: operations.size, kind: selected?.kind, message: selected?.message, messageKey: selected?.messageKey });
      if (phase === "waiting") {
        // Preserve the original delay when other operations join or change their message.
        const remaining = 120 - (Date.now() - waitStartedAt);
        if (remaining <= 0) {
          visibleAt = waitStartedAt + 120;
          publish({ ...snapshot, phase: "visible" });
        } else {
          timer = setTimeout(() => {
            visibleAt = Date.now();
            publish({ ...snapshot, phase: "visible" });
          }, remaining);
        }
      }
      return;
    }
    if (snapshot.phase === "waiting" || snapshot.phase === "idle") { publish(EMPTY_LOADING); return; }
    publish({ ...snapshot, active: 0 });
    const exit = () => {
      publish({ ...snapshot, phase: "exiting" });
      timer = setTimeout(() => publish(EMPTY_LOADING), 120);
    };
    const remaining = 300 - (Date.now() - visibleAt);
    if (remaining > 0) timer = setTimeout(exit, remaining);
    else exit();
  }
  let waitStartedAt = 0;
  function begin(description: LoadingDescription, elapsedMs = 0): LoadingHandle {
    const id = ++sequence;
    if (snapshot.phase === "idle") waitStartedAt = Date.now() - elapsedMs;
    operations.set(id, description);
    reconcile();
    return {
      update(next) { if (operations.has(id)) { operations.set(id, next); reconcile(); } },
      end() { if (operations.delete(id)) reconcile(); },
    };
  }
  function finishNavigation(id?: number) {
    if (navigation && (id === undefined || id === navigation.id)) {
      const current = navigation;
      navigation = undefined;
      current.handle.end();
    }
  }
  const store = {
    begin,
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    startNavigation(href: string | undefined, managed: boolean) {
      // Acquire before releasing the previous generation to preserve a continuous presentation.
      const handle = begin({ kind: "route" });
      finishNavigation();
      const id = ++sequence;
      navigation = { id, href, managed, handle };
      return id;
    },
    finishNavigation,
    commitRoute(href: string) {
      const key = routeKey(href);
      const previous = committedHref;
      committedHref = key;
      if (!navigation) return;
      const target = navigation.href ? routeKey(navigation.href) : undefined;
      // Same-URL refresh stays managed until its transition ends. A push that
      // lands on a different route must release the overlay even if that
      // transition never reports completion.
      const arrivedFromElsewhere = Boolean(previous && previous !== key && target === key);
      if (!navigation.managed || arrivedFromElsewhere) finishNavigation(navigation.id);
    },
    clearNavigation() { finishNavigation(); },
    subscribeNavigations(listener: (href: string) => void) {
      navigationListeners.add(listener);
      return () => { navigationListeners.delete(listener); };
    },
    observeNavigation(href: string) {
      const key = routeKey(href);
      if (committedHref === key) return;
      if (navigationListeners.size) navigationListeners.forEach((listener) => listener(key));
      else store.startNavigation(key, false);
    },
  };
  return store;
}

export function routeKey(href: string) {
  const url = new URL(href, "https://salesandcollect.com");
  const search = url.searchParams.toString();
  return search ? `${url.pathname}?${search}` : url.pathname;
}

export const loadingStore = createLoadingStore();
// Only synchronous router dispatches read this; no router internals or history patches are used.
let dispatchFeedback: LoadingFeedback | undefined;
export function withLoadingFeedback<T>(feedback: LoadingFeedback, callback: () => T): T {
  const previous = dispatchFeedback;
  dispatchFeedback = feedback;
  try { return callback(); } finally { dispatchFeedback = previous; }
}
export function observeRouterNavigation(href: string) {
  if (dispatchFeedback !== undefined) return;
  loadingStore.observeNavigation(href);
}
