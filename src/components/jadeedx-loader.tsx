"use client";

import { Suspense, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useI18n } from "@/components/language-provider";
import { loadingStore, type LoadingHandle, type LoadingKind } from "@/lib/loading/loading-store";
import type { MessageKey } from "@/lib/i18n/message-keys";
import { LoadingVisual } from "@/components/loading/global-loading-host";

type JadeedXLoaderProps = {
  variant?: "page" | "overlay";
  message?: string;
  messageKey?: MessageKey;
  kind?: LoadingKind;
};

/** Compatibility adapter: instances register work; the root host owns the screen. */
export function JadeedXLoader(props: JadeedXLoaderProps) {
  return <Suspense fallback={null}><LoadingAdapter {...props} /></Suspense>;
}

function LoadingAdapter({ variant = "page", message, messageKey, kind = variant === "page" ? "route" : "action" }: JadeedXLoaderProps) {
  const { t, dir } = useI18n();
  const pathname = usePathname();
  const search = useSearchParams();
  const embedded = Boolean(pathname && /\/print\/?$/.test(pathname) && search.get("embed") === "1");
  // The Dashboard has its own skeleton, including when an ancestor loading
  // boundary renders before the ERP shell is ready. Actions/language keep theirs.
  const dashboardRoute = kind === "route" && pathname === "/";
  const [adopted, setAdopted] = useState(false);
  const handle = useRef<LoadingHandle | null>(null);
  const fallback = useRef<HTMLDivElement>(null);
  const begin = useEffectEvent((elapsed: number) => loadingStore.begin({ kind, message, messageKey }, elapsed));
  useLayoutEffect(() => {
    if (embedded || dashboardRoute) return;
    const elapsed = fallback.current?.getAnimations()[0]?.currentTime;
    handle.current = begin(typeof elapsed === "number" ? elapsed : 0);
    setAdopted(true);
    return () => { handle.current?.end(); handle.current = null; };
  }, [embedded, dashboardRoute]);
  useEffect(() => { handle.current?.update({ kind, message, messageKey }); }, [kind, message, messageKey]);
  // Streaming HTML has a lightweight fallback before hydration can register its lease.
  // An adopted fallback never creates another portal or scroll lock.
  if (embedded || dashboardRoute || variant !== "page" || adopted) return null;
  return <div ref={fallback} className="jx-loader-ssr print:hidden" role="status" aria-live="polite" data-loading-fallback="">
    <LoadingVisual message={messageKey ? t(messageKey) : message ?? t("common.loadingWorkspace")} dir={dir} />
  </div>;
}
