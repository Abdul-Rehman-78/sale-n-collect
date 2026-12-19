import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createLoadingStore } from "./loading-store";

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe("shared loading lifecycle", () => {
  it("does not flash for an operation completed before the reveal delay", () => {
    const store = createLoadingStore();
    const task = store.begin({ kind: "action", message: "Posting" });
    vi.advanceTimersByTime(119);
    expect(store.getSnapshot().phase).toBe("waiting");
    task.end();
    vi.advanceTimersByTime(1000);
    expect(store.getSnapshot().phase).toBe("idle");
  });

  it("keeps a revealed loader visible before fading and releasing the screen", () => {
    const store = createLoadingStore();
    const task = store.begin({ kind: "action" });
    vi.advanceTimersByTime(120);
    expect(store.getSnapshot().phase).toBe("visible");
    task.end();
    vi.advanceTimersByTime(299);
    expect(store.getSnapshot().phase).toBe("visible");
    vi.advanceTimersByTime(1);
    expect(store.getSnapshot().phase).toBe("exiting");
    vi.advanceTimersByTime(120);
    expect(store.getSnapshot().phase).toBe("idle");
  });

  it("keeps the remaining operation active regardless of completion order", () => {
    const store = createLoadingStore();
    const first = store.begin({ kind: "action", message: "First" });
    const second = store.begin({ kind: "action", message: "Second" });
    vi.advanceTimersByTime(500);
    first.end(); first.end();
    expect(store.getSnapshot().message).toBe("Second");
    expect(store.getSnapshot().active).toBe(1);
    expect(store.getSnapshot().phase).toBe("visible");
    second.end();
    vi.advanceTimersByTime(120);
    expect(store.getSnapshot().phase).toBe("idle");
  });

  it("prioritizes an action over language and route work and keeps its label through exit", () => {
    const store = createLoadingStore();
    const action = store.begin({ kind: "action", message: "Sending" });
    const route = store.begin({ kind: "route", message: "Opening" });
    vi.advanceTimersByTime(500);
    expect(store.getSnapshot().message).toBe("Sending");
    action.end();
    expect(store.getSnapshot().message).toBe("Opening");
    route.end();
    expect(store.getSnapshot().message).toBe("Opening");
  });

  it("does not restart or disappear during an action-to-route handoff", () => {
    const store = createLoadingStore();
    const action = store.begin({ kind: "action" });
    vi.advanceTimersByTime(500);
    action.end();
    const navigation = store.startNavigation("/docs/sale_invoice/SI-1", true);
    vi.advanceTimersByTime(200);
    expect(store.getSnapshot().phase).toBe("visible");
    store.finishNavigation(navigation);
    vi.advanceTimersByTime(120);
    expect(store.getSnapshot().phase).toBe("idle");
  });

  it("cannot dismiss a newer navigation from an older completion", () => {
    const store = createLoadingStore();
    const first = store.startNavigation("/sales", true);
    const second = store.startNavigation("/purchases", true);
    store.finishNavigation(first);
    vi.advanceTimersByTime(120);
    expect(store.getSnapshot().phase).toBe("visible");
    store.finishNavigation(second);
    vi.advanceTimersByTime(420);
    expect(store.getSnapshot().phase).toBe("idle");
  });

  it("completes a managed push once a different route commits", () => {
    const store = createLoadingStore();
    store.commitRoute("/");
    store.startNavigation("/collections/receivables", true);
    vi.advanceTimersByTime(120);
    expect(store.getSnapshot().phase).toBe("visible");
    store.commitRoute("/collections/receivables");
    vi.advanceTimersByTime(420);
    expect(store.getSnapshot().phase).toBe("idle");
  });

  it("does not complete a managed refresh on a URL commit", () => {
    const store = createLoadingStore();
    const navigation = store.startNavigation("/sales", true);
    store.commitRoute("/sales");
    vi.advanceTimersByTime(120);
    expect(store.getSnapshot().active).toBe(1);
    store.finishNavigation(navigation);
    vi.advanceTimersByTime(420);
    expect(store.getSnapshot().phase).toBe("idle");
  });

  it("retains a streaming fallback after browser navigation commits", () => {
    const store = createLoadingStore();
    store.startNavigation("/company", false);
    const boundary = store.begin({ kind: "route" });
    store.commitRoute("/company");
    vi.advanceTimersByTime(120);
    expect(store.getSnapshot().active).toBe(1);
    boundary.end();
    vi.advanceTimersByTime(420);
    expect(store.getSnapshot().phase).toBe("idle");
  });

  it("cancels an exit when another operation begins without a second reveal delay", () => {
    const store = createLoadingStore();
    const first = store.begin({ kind: "action" });
    vi.advanceTimersByTime(500);
    first.end();
    expect(store.getSnapshot().phase).toBe("exiting");
    const second = store.begin({ kind: "action" });
    expect(store.getSnapshot().phase).toBe("visible");
    second.end();
    vi.advanceTimersByTime(120);
    expect(store.getSnapshot().phase).toBe("idle");
  });
  it("adopts an already visible streamed fallback without another reveal delay", () => {
    const store = createLoadingStore();
    const boundary = store.begin({ kind: "route" }, 220);
    expect(store.getSnapshot().phase).toBe("visible");
    boundary.end();
    vi.advanceTimersByTime(199);
    expect(store.getSnapshot().phase).toBe("visible");
    vi.advanceTimersByTime(1);
    expect(store.getSnapshot().phase).toBe("exiting");
  });

  it("completes an unmanaged navigation when a server redirect commits a different URL", () => {
    const store = createLoadingStore();
    store.startNavigation("/protected", false);
    store.commitRoute("/login");
    vi.advanceTimersByTime(1000);
    expect(store.getSnapshot().phase).toBe("idle");
  });

  it("does not acquire a navigation for equivalent query encodings or hash-only history", () => {
    const store = createLoadingStore();
    store.commitRoute("/login?q=a+b");
    store.observeNavigation("/login?q=a%20b#details");
    vi.advanceTimersByTime(1000);
    expect(store.getSnapshot().phase).toBe("idle");
  });

  it("lets the provider own completion even when a traversal redirects to the current route", () => {
    const store = createLoadingStore();
    store.commitRoute("/login");
    let generation: number | undefined;
    store.subscribeNavigations((href) => { generation = store.startNavigation(href, true); });
    store.observeNavigation("/protected");
    vi.advanceTimersByTime(120);
    expect(store.getSnapshot().active).toBe(1);
    store.commitRoute("/login");
    store.finishNavigation(generation);
    vi.advanceTimersByTime(420);
    expect(store.getSnapshot().phase).toBe("idle");
  });

});
