"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { useI18n } from "@/components/language-provider";
import { EMPTY_LOADING, loadingStore } from "@/lib/loading/loading-store";
import { InvoiceLoadingMark } from "./invoice-loading-mark";

export function LoadingVisual({ message, dir = "ltr" }: { message: string; dir?: "ltr" | "rtl" }) {
  return <div className="jx-loader-composition" dir="ltr">
    <InvoiceLoadingMark className="h-16 w-14" />
    <div className="jx-loader-wordmark">Amekit <span>Sales and Collect</span></div>
    <p className="jx-loader-message" dir={dir}>{message}</p>
  </div>;
}

export function GlobalLoadingHost() {
  const state = useSyncExternalStore(loadingStore.subscribe, loadingStore.getSnapshot, () => EMPTY_LOADING);
  const { t, dir } = useI18n();
  const returnFocus = useRef<HTMLElement | null>(null);
  // Route changes are covered by per-route skeletons (loading.tsx), so they never raise a full-screen loader.
  const present = (state.phase === "visible" || state.phase === "exiting") && state.kind !== "route";
  const embedded = typeof window !== "undefined" && /\/print\/?$/.test(window.location.pathname) && new URLSearchParams(window.location.search).get("embed") === "1";
  useEffect(() => {
    if (state.phase === "waiting") returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  }, [state.phase]);
  const busy = state.active > 0 && !embedded;
  useEffect(() => {
    const main = document.querySelector("#main-content");
    if (!main || !busy) return;
    const previous = main.getAttribute("aria-busy");
    main.setAttribute("aria-busy", "true");
    return () => { if (previous === null) main.removeAttribute("aria-busy"); else main.setAttribute("aria-busy", previous); };
  }, [busy]);
  if (!present || embedded) return null;
  const message = state.messageKey ? t(state.messageKey) : state.message ?? t("common.loadingWorkspace");
  return <Dialog.Root open modal disablePointerDismissal onOpenChange={(_, details) => details.cancel()}>
    <Dialog.Portal>
      <Dialog.Backdrop className="jx-loader-backdrop print:hidden" data-exiting={state.phase === "exiting" || undefined} />
      <Dialog.Popup className="jx-loader-popup print:hidden" data-global-loader="" data-exiting={state.phase === "exiting" || undefined}
        finalFocus={() => returnFocus.current?.isConnected ? returnFocus.current : document.querySelector<HTMLElement>("#main-content") ?? false}>
        <Dialog.Title className="sr-only">Amekit Sales and Collect</Dialog.Title>
        <Dialog.Description render={<div role="status" aria-live="polite" aria-atomic="true" />}>
          <LoadingVisual message={message} dir={dir} />
        </Dialog.Description>
      </Dialog.Popup>
    </Dialog.Portal>
  </Dialog.Root>;
}
