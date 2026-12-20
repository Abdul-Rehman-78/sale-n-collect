"use client";

import { useCallback, useOptimistic, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLoadingNavigation } from "@/components/loading/loading-provider";
import { withLoadingFeedback } from "@/lib/loading/loading-store";

export function parseInternalHref(href: string): { pathname: string; key: string } | null {
  if (!href || !href.startsWith("/") || href.startsWith("//")) return null;
  try {
    const url = new URL(href, "https://salesandcollect.com");
    return { pathname: url.pathname, key: `${url.pathname}${url.search}` };
  } catch {
    return null;
  }
}

/** `/docs/<type>/new`: editors that open through the page-level "New" buttons. */
export function isNewDocumentPath(pathname: string) {
  return /^\/docs\/[^/]+\/new\/?$/.test(pathname);
}

export function resolveOptimisticPath(pathname: string, optimisticPath: string) {
  const pendingPath = optimisticPath !== pathname ? optimisticPath : null;
  return {
    displayedPath: pendingPath ?? pathname,
    pendingPath,
  };
}

/**
 * Updates the active nav highlight and shows the target route skeleton immediately on click,
 * then hands off seamlessly to the committed page once Next.js finishes the transition.
 */
export function useOptimisticNavigation(pathname: string) {
  const router = useRouter();
  const runNavigation = useLoadingNavigation();
  const [, startNavTransition] = useTransition();
  const [optimisticPath, setOptimisticPath] = useOptimistic(pathname);
  const { displayedPath, pendingPath } = resolveOptimisticPath(pathname, optimisticPath);

  const navigateTo = useCallback(
    (href: string) => {
      const parsed = parseInternalHref(href);
      if (!parsed) return;

      const currentKey =
        typeof window !== "undefined"
          ? `${window.location.pathname}${window.location.search}`
          : pathname;

      if (pendingPath === null && parsed.key === currentKey) return;
      if (pendingPath !== null && parsed.pathname === pendingPath && parsed.key === currentKey) return;

      // Same path as the "New" buttons on the Sales/Purchases pages: keep the current page in place
      // under the full-screen loader until the editor is ready, instead of swapping skeletons.
      if (isNewDocumentPath(parsed.pathname)) {
        runNavigation(() => router.push(href), "global", href);
        return;
      }

      startNavTransition(() => {
        setOptimisticPath(parsed.pathname);
        withLoadingFeedback("local", () => {
          router.push(href);
        });
      });
    },
    [pathname, pendingPath, router, runNavigation, setOptimisticPath],
  );

  return { displayedPath, pendingPath, navigateTo };
}
