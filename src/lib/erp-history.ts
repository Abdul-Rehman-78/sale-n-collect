const HISTORY_INDEX = "__jadeedxHistoryIndex";
const trackedWindows = new WeakSet<Window>();

export function erpHistoryIndex(state: unknown): number | null {
  const index = state && typeof state === "object" ? (state as Record<string, unknown>)[HISTORY_INDEX] : undefined;
  return typeof index === "number" && Number.isSafeInteger(index) ? index : null;
}

/** Keep browser entry positions available where the Navigation API is absent. */
export function ensureErpHistoryTracking() {
  if (typeof window === "undefined" || trackedWindows.has(window)) return;
  trackedWindows.add(window);
  const history = window.history;
  let index = erpHistoryIndex(history.state) ?? 0;
  const push = history.pushState.bind(history);
  const replace = history.replaceState.bind(history);
  const tagged = (state: unknown, position: number) => ({ ...(state && typeof state === "object" ? state : {}), [HISTORY_INDEX]: position });
  replace(tagged(history.state, index), "");
  history.pushState = (state, title, url) => {
    const next = index + 1;
    push(tagged(state, next), title, url);
    index = next;
  };
  history.replaceState = (state, title, url) => replace(tagged(state, index), title, url);
  window.addEventListener("popstate", (event) => {
    const destination = erpHistoryIndex(event.state);
    if (destination != null) index = destination;
  }, true);
}
