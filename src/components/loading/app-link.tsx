"use client";

import NextLink from "next/link";
import type { ComponentProps } from "react";
import { useLoadingRouter } from "./loading-provider";

/** Retains Next's prefetch and anchor semantics; only accepted in-app navigation is tracked. */
export function AppLink({ onNavigate, href, replace, scroll, transitionTypes, ...props }: ComponentProps<typeof NextLink>) {
  const router = useLoadingRouter();
  return <NextLink {...props} href={href} replace={replace} scroll={scroll} transitionTypes={transitionTypes} onNavigate={(event) => {
    let cancelled = false;
    onNavigate?.({ preventDefault() { cancelled = true; event.preventDefault(); } });
    if (cancelled) return;
    // Existing application links use strings. Preserve native Next handling for URL objects.
    if (typeof href !== "string") return;
    event.preventDefault();
    router[replace ? "replace" : "push"](href, { scroll, transitionTypes });
  }} />;
}
