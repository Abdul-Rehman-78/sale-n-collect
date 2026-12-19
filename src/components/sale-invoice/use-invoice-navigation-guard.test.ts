import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ cleanups: [] as Array<() => void>, push: vi.fn() }));
vi.mock("react", () => ({
  useRef: (current: unknown) => ({ current }),
  useEffect: (effect: () => void | (() => void)) => { const cleanup = effect(); if (cleanup) state.cleanups.push(cleanup); },
}));
vi.mock("@/components/loading/loading-provider", () => ({ useLoadingRouter: () => ({ push: state.push }) }));

import { INVOICE_NAVIGATION_EVENT, subscribeNavigationConfirm, useInvoiceNavigationGuard } from "./use-invoice-navigation-guard";

let windowEvents: EventTarget;
let documentEvents: EventTarget;
let confirm: ReturnType<typeof vi.fn>;
let go: ReturnType<typeof vi.fn>;

function linkClick(path = "/purchases/import") {
  const event = new Event("click", { cancelable: true });
  Object.defineProperty(event, "button", { value: 0 });
  Object.defineProperty(event, "target", { value: { closest: () => ({ href: `http://localhost:3000${path}`, target: "", hasAttribute: () => false }) } });
  documentEvents.dispatchEvent(event);
  return event;
}

beforeEach(() => {
  vi.clearAllMocks();
  windowEvents = new EventTarget(); documentEvents = new EventTarget();
  confirm = vi.fn(() => false); go = vi.fn();
  const location = { href: "http://localhost:3000/purchases/import/review", origin: "http://localhost:3000", pathname: "/purchases/import/review", search: "", assign: vi.fn() };
  const history = { state: { __jadeedxHistoryIndex: 3, __NA: true }, go, back: vi.fn(), pushState: vi.fn(), replaceState: vi.fn() };
  history.pushState.mockImplementation((data, _title, url) => { history.state = data; if (url) location.href = String(url); });
  history.replaceState.mockImplementation((data, _title, url) => { history.state = data; if (url) location.href = String(url); });
  vi.stubGlobal("window", Object.assign(windowEvents, { confirm, history, location, navigation: Object.assign(new EventTarget(), { currentEntry: { index: 3 } }) }));
  vi.stubGlobal("document", documentEvents);
});
afterEach(() => { state.cleanups.splice(0).forEach((cleanup) => cleanup()); vi.unstubAllGlobals(); });

describe("purchase import custom navigation confirmation", () => {
  it("holds a link navigation until Discard changes, then navigates once without another prompt", () => {
    let proceed: (() => void) | undefined;
    const prompt = vi.fn((callback: () => void) => { proceed = callback; });
    useInvoiceNavigationGuard(true, "Unsaved import changes", prompt);
    expect(linkClick().defaultPrevented).toBe(true);
    expect(state.push).not.toHaveBeenCalled();
    expect(confirm).not.toHaveBeenCalled();
    proceed?.();
    expect(state.push).toHaveBeenCalledExactlyOnceWith("/purchases/import");
    expect(linkClick("/docs/purchase_invoice").defaultPrevented).toBe(false);
    expect(prompt).toHaveBeenCalledTimes(1);
  });

  it("keeps unsaved changes protected when the user dismisses the dialog", () => {
    const prompt = vi.fn();
    useInvoiceNavigationGuard(true, "Unsaved import changes", prompt);
    linkClick(); // Keep reviewing does not invoke the queued continuation.
    expect(linkClick().defaultPrevented).toBe(true);
    expect(prompt).toHaveBeenCalledTimes(2);
    expect(state.push).not.toHaveBeenCalled();
  });

  it("defers the shell back action and resumes its original callback on confirmation", () => {
    let proceed: (() => void) | undefined;
    const back = vi.fn();
    useInvoiceNavigationGuard(true, "Unsaved import changes", (callback) => { proceed = callback; });
    const event = new CustomEvent(INVOICE_NAVIGATION_EVENT, { cancelable: true, detail: { proceed: back } });
    windowEvents.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(back).not.toHaveBeenCalled();
    proceed?.();
    expect(back).toHaveBeenCalledTimes(1);
  });

  it("holds browser history navigation until confirmation", () => {
    let proceed: (() => void) | undefined;
    useInvoiceNavigationGuard(true, "Unsaved import changes", (callback) => { proceed = callback; });
    const event = new Event("navigate", { cancelable: true });
    Object.assign(event, { navigationType: "traverse", destination: { index: 2 } });
    (window as unknown as { navigation: EventTarget }).navigation.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(go).not.toHaveBeenCalled();
    proceed?.();
    expect(go).toHaveBeenCalledExactlyOnceWith(-1);
  });

  it("asks the in-app dialog instead of the browser confirm, and still blocks unload", () => {
    const prompt = vi.fn();
    const unsubscribe = subscribeNavigationConfirm(prompt);
    useInvoiceNavigationGuard(true);
    expect(linkClick().defaultPrevented).toBe(true);
    expect(confirm).not.toHaveBeenCalled();
    expect(prompt).toHaveBeenCalledWith({
      message: "You have unsaved invoice changes. Discard them and leave?",
      proceed: expect.any(Function),
    });
    const event = new Event("beforeunload", { cancelable: true });
    windowEvents.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    unsubscribe();
  });

  it("uses the browser confirm only when the in-app dialog is not mounted", () => {
    useInvoiceNavigationGuard(true);
    expect(linkClick().defaultPrevented).toBe(true);
    expect(confirm).toHaveBeenCalledWith("You have unsaved invoice changes. Discard them and leave?");
  });

  it.each([{ destination: 1, restore: 2, resume: -2 }, { destination: 4, restore: -1, resume: 1 }])("restores and resumes entry $destination without the Navigation API", ({ destination, restore, resume }) => {
    Object.assign(window, { navigation: undefined });
    let proceed: (() => void) | undefined;
    useInvoiceNavigationGuard(true, "Unsaved import changes", (callback) => { proceed = callback; });
    const nextRouter = vi.fn();
    windowEvents.addEventListener("popstate", nextRouter);
    const event = new Event("popstate");
    Object.assign(event, { state: { __jadeedxHistoryIndex: destination } });
    windowEvents.dispatchEvent(event);
    expect(nextRouter).not.toHaveBeenCalled();
    expect(go).toHaveBeenCalledExactlyOnceWith(restore);
    proceed?.();
    expect(go.mock.calls).toEqual([[restore], [resume]]);
  });

  it("does not re-prompt when a non-cancelable traversal is being restored", () => {
    let proceed: (() => void) | undefined;
    const prompt = vi.fn((callback: () => void) => { proceed = callback; });
    useInvoiceNavigationGuard(true, "Unsaved import changes", prompt);
    const navigation = (window as unknown as { navigation: EventTarget & { currentEntry: { index: number } } }).navigation;
    const original = new Event("navigate");
    Object.assign(original, { navigationType: "traverse", destination: { index: 1 } });
    navigation.dispatchEvent(original);
    const pop = new Event("popstate");
    Object.assign(pop, { state: { __jadeedxHistoryIndex: 1 } });
    windowEvents.dispatchEvent(pop);
    navigation.currentEntry.index = 1;
    const restoring = new Event("navigate", { cancelable: true });
    Object.assign(restoring, { navigationType: "traverse", destination: { index: 3 } });
    navigation.dispatchEvent(restoring);
    expect(restoring.defaultPrevented).toBe(false);
    expect(prompt).toHaveBeenCalledTimes(1);
    proceed?.();
    expect(go.mock.calls).toEqual([[2], [-2]]);
  });

  it("protects older untagged entries without guessing a traversal direction", () => {
    Object.assign(window, { navigation: undefined });
    let proceed: (() => void) | undefined;
    useInvoiceNavigationGuard(true, "Unsaved import changes", (callback) => { proceed = callback; });
    window.location.href = "http://localhost:3000/legacy";
    const event = new Event("popstate"); Object.assign(event, { state: null });
    windowEvents.dispatchEvent(event);
    expect(window.location.href).toBe("http://localhost:3000/purchases/import/review");
    expect(window.history.state).toMatchObject({ __NA: true });
    expect(go).not.toHaveBeenCalled();
    proceed?.();
    expect(window.history.back).toHaveBeenCalledTimes(1);
  });
});
