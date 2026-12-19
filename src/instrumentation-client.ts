import { observeRouterNavigation } from "@/lib/loading/loading-store";

export function onRouterTransitionStart(url: string) {
  const target = new URL(url, window.location.href);
  if (target.origin !== window.location.origin) return;
  observeRouterNavigation(`${target.pathname}${target.search}`);
}
