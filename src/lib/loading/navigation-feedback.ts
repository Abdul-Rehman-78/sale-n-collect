import type { LoadingFeedback } from "./loading-store";

/** The signed-in Dashboard owns its loading UI; public home navigation keeps the default. */
export function navigationFeedbackForTarget(
  feedback: LoadingFeedback,
  href: string | undefined,
  baseUrl: string,
  hasErpShell: boolean,
): LoadingFeedback {
  if (feedback !== "global" || !hasErpShell) return feedback;
  const target = new URL(href ?? baseUrl, baseUrl);
  return target.origin === new URL(baseUrl).origin && target.pathname === "/" ? "local" : feedback;
}
